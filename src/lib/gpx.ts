import { haversine, simplify } from './geo'
import { routeLegs } from './planner'
import { newPoint } from './trip'
import type { LonLat, Point, Trip } from './types'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const at = (tag: string, [lon, lat]: LonLat, inner = '') => `<${tag} lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}">${inner}</${tag}>`

/** Un segmento por día y un waypoint por cada parada. */
export function toGpx(trip: Trip): string {
  const legs = routeLegs(trip)
  const segments: LonLat[][] = []
  for (const l of legs) (segments[l.day] ??= []).push(...l.leg.coords)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="App Overland" xmlns="http://www.topografix.com/GPX/1/1">',
    `<metadata><name>${esc(trip.name)}</name></metadata>`,
    ...trip.points.filter((p) => p.kind !== 'via').map((p) => at('wpt', [p.lon, p.lat], `<name>${esc(p.name)}</name><desc>${esc(p.note)}</desc><type>${p.kind}</type>`)),
    `<trk><name>${esc(trip.name)}</name>${segments.map((s) => `<trkseg>${s.map((c) => at('trkpt', c)).join('')}</trkseg>`).join('')}</trk>`,
    '</gpx>',
  ].join('\n')
}

/** Los tracks conservan su trazado exacto; las rutas (rte) se recalculan por caminos. */
export function fromGpx(text: string): Point[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.querySelector('parsererror') || !doc.querySelector('gpx')) throw new Error('formato')
  const read = (el: Element): LonLat => [Number(el.getAttribute('lon')), Number(el.getAttribute('lat'))]
  const valid = (c: LonLat) => Number.isFinite(c[0]) && Number.isFinite(c[1])
  const label = (el: Element) => [...el.children].find((c) => c.localName === 'name')?.textContent?.trim() ?? ''
  const kind = (el: Element): Point['kind'] => {
    const k = [...el.children].find((c) => c.localName === 'type')?.textContent
    return (['camp', 'fuel', 'ferry', 'border', 'park', 'sight'] as const).find((x) => x === k) ?? 'stop'
  }
  const waypoints = [...doc.getElementsByTagName('wpt')].map((el) => ({ c: read(el), name: label(el), kind: kind(el) })).filter((w) => valid(w.c))
  const line = simplify([...doc.getElementsByTagName('trkpt')].map(read).filter(valid), 0.00003)
  if (line.length > 1) {
    // Cada waypoint a menos de 1 km del track lo corta en su vértice más cercano.
    const cuts = new Map<number, { name: string; kind: Point['kind'] }>([[0, { name: '', kind: 'stop' }], [line.length - 1, { name: '', kind: 'stop' }]])
    for (const w of waypoints) {
      let best = 0
      let dist = Infinity
      line.forEach((c, i) => {
        const d = haversine(c, w.c)
        if (d < dist) [best, dist] = [i, d]
      })
      if (dist < 1) cuts.set(best, w)
    }
    const order = [...cuts].sort((a, b) => a[0] - b[0])
    return order.map(([i, w], n) => newPoint(line[i][1], line[i][0], { name: w.name, kind: w.kind, ...(n ? { geom: line.slice(order[n - 1][0], i + 1) } : {}) }))
  }
  const route = [...doc.getElementsByTagName('rtept')].map((el) => ({ c: read(el), name: label(el), kind: kind(el) })).filter((w) => valid(w.c))
  const points = (route.length ? route : waypoints).map((w) => newPoint(w.c[1], w.c[0], { name: w.name, kind: w.kind }))
  if (!points.length) throw new Error('vacío')
  return points
}
