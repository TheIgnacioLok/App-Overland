import { decodePolyline, encodePolyline, haversine, lineKm, simplify } from './geo'
import type { Leg, LonLat, Point } from './types'

const SERVER = 'https://valhalla1.openstreetmap.de'
/** El servidor es público y gratuito: una consulta a la vez, separadas por más de un segundo. */
const GAP_MS = 1100
/** Velocidad supuesta en los tramos rectos o importados, donde no hay datos del camino. */
export const OFFROAD_KMH = 20
const MAX_TRACE_POINTS = 15000
const MAX_TRACE_KM = 180
/** Segundos que debe ahorrar una ruta para pasar por otro país. Sin esto, de Colchane a Visviri se va por Bolivia. */
const BORDER_PENALTY = 7200
/** Hasta esta distancia, un punto de paso se pega al camino en vez de crear un desvío de ida y vuelta. */
const SNAP_KM = 3

const pos = (p: Point) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`
const near = (a: LonLat, p: Point) => haversine(a, [p.lon, p.lat]) < 0.02

/** El trazado importado deja de valer si alguien mueve uno de sus extremos. */
export function importedLine(from: Point, to: Point): LonLat[] | undefined {
  const g = to.geom
  return g && g.length > 1 && near(g[0], from) && near(g[g.length - 1], to) ? g : undefined
}

export function legKey(from: Point, to: Point): string {
  return `${importedLine(from, to) ? `gpx-${to.id}` : to.mode}|${pos(from)}|${pos(to)}`
}

export function straightLeg(line: LonLat[], status: Leg['status']): Leg {
  const km = lineKm(line)
  return { coords: line, km, hours: km / OFFROAD_KMH, ferryKm: 0, unpavedKm: km, unpavedHours: km / OFFROAD_KMH, elev: [], countries: [], status }
}

class NoRoute extends Error {}

let queue: Promise<unknown> = Promise.resolve()
let last = 0
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Alguien movió el punto antes de que le tocara el turno a esta consulta. */
class Stale extends Error {}

function call<T>(path: string, body: unknown, needed: () => boolean): Promise<T> {
  const run = async (): Promise<T> => {
    if (!needed()) throw new Stale()
    for (let attempt = 0; ; attempt++) {
      await sleep(Math.max(0, last + GAP_MS - Date.now()))
      last = Date.now()
      const res = await fetch(`${SERVER}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      })
      if (res.ok) return res.json()
      if (res.status === 400) throw new NoRoute(await res.text())
      if (attempt === 2) throw new Error(`HTTP ${res.status}`)
      await sleep(4000 * (attempt + 1))
    }
  }
  const p = queue.then(run)
  queue = p.catch(() => {})
  return p
}

interface RouteResponse {
  trip: {
    summary: { length: number; time: number }
    legs: { shape: string; elevation?: number[]; maneuvers: { type: number; length: number }[] }[]
  }
}
interface TraceResponse {
  edges?: { length: number; speed?: number; unpaved?: boolean }[]
  admins?: { country_code?: string }[]
}

const FERRY_ENTER = 28

/** Calcula un tramo, o devuelve null si dejó de necesitarse mientras esperaba. */
export async function routeLeg(from: Point, to: Point, needed: () => boolean = () => true): Promise<Leg | null> {
  const ends: LonLat[] = [[from.lon, from.lat], [to.lon, to.lat]]
  const imported = importedLine(from, to)
  if (imported || to.mode === 'straight') {
    const leg = straightLeg(imported ?? ends, imported ? 'ok' : 'straight')
    leg.elev = await heights(leg.coords, leg.km, needed).catch(() => [])
    return leg
  }
  try {
    const { trip } = await call<RouteResponse>('route', {
      locations: ends.map(([lon, lat]) => ({ lat, lon })),
      costing: 'auto',
      // "shortest" es lo que en la práctica hace que el servicio tome huellas; use_tracks no cambia la ruta.
      costing_options: { auto: { country_crossing_penalty: BORDER_PENALTY, ...(to.mode === 'track' && { shortest: true }) } },
      elevation_interval: haversine(ends[0], ends[1]) < 40 ? 150 : 500,
    }, needed)
    const r = trip.legs[0]
    const shape = decodePolyline(r.shape)
    const end = shape[shape.length - 1]
    if (to.kind === 'via' && haversine(end, ends[1]) <= SNAP_KM) ends[1] = end
    // Si el punto quedó lejos de un camino, se une a él en línea recta y esa distancia también cuenta.
    const gap = haversine(ends[0], shape[0]) + haversine(end, ends[1])
    const surface = await roadInfo(shape, needed).catch(() => null)
    return {
      coords: [ends[0], ...simplify(shape), ends[1]],
      km: trip.summary.length + gap,
      hours: trip.summary.time / 3600 + gap / OFFROAD_KMH,
      ferryKm: r.maneuvers.reduce((s, m) => s + (m.type === FERRY_ENTER ? m.length : 0), 0),
      unpavedKm: surface && surface.km + gap,
      unpavedHours: surface ? surface.hours + gap / OFFROAD_KMH : 0,
      elev: (r.elevation ?? []).filter((m) => m > -500).map(Math.round),
      countries: surface?.countries ?? [],
      status: 'ok',
    }
  } catch (e) {
    if (e instanceof Stale) return null
    return straightLeg(ends, e instanceof NoRoute ? 'noroute' : 'offline')
  }
}

async function heights(line: LonLat[], km: number, needed: () => boolean): Promise<number[]> {
  const res = await call<{ height: (number | null)[] }>('height', {
    encoded_polyline: encodePolyline(simplify(line, 0.0002)),
    resample_distance: Math.max(100, Math.round(km * 4)),
  }, needed)
  return res.height.filter((m): m is number => m !== null).map(Math.round)
}

interface RoadInfo {
  km: number
  hours: number
  countries: string[]
}

/** Parte la línea para respetar los límites de puntos y distancia de cada consulta. */
export function chunks(shape: LonLat[], maxKm = MAX_TRACE_KM, maxPoints = MAX_TRACE_POINTS): LonLat[][] {
  const out: LonLat[][] = []
  let start = 0
  let km = 0
  for (let i = 1; i < shape.length; i++) {
    const d = haversine(shape[i - 1], shape[i])
    if (i - start >= maxPoints || (km + d > maxKm && i - 1 > start)) {
      out.push(shape.slice(start, i))
      start = i - 1
      km = 0
    }
    km += d
  }
  out.push(shape.slice(start))
  return out
}

async function roadInfo(shape: LonLat[], needed: () => boolean): Promise<RoadInfo> {
  const info: RoadInfo = { km: 0, hours: 0, countries: [] }
  for (const part of chunks(shape)) {
    const { edges = [], admins = [] } = await call<TraceResponse>('trace_attributes', {
      encoded_polyline: encodePolyline(part),
      costing: 'auto',
      shape_match: 'walk_or_snap',
      filters: { attributes: ['edge.length', 'edge.unpaved', 'edge.speed', 'node.admin_index', 'admin.country_code'], action: 'include' },
    }, needed)
    for (const a of admins) if (a.country_code && !info.countries.includes(a.country_code)) info.countries.push(a.country_code)
    for (const e of edges) {
      if (!e.unpaved) continue
      info.km += e.length
      info.hours += e.length / (e.speed || OFFROAD_KMH)
    }
  }
  return info
}
