import { legKey, straightLeg } from './routing'
import type { Currency, Leg, Point, Settings, Trip } from './types'

export interface RouteLeg {
  from: Point
  to: Point
  /** Índice de `to` en trip.points. */
  index: number
  day: number
  leg: Leg
  pending: boolean
}

export interface Day {
  number: number
  date: Date | null
  legs: RouteLeg[]
  /** Paradas del día, sin los puntos de paso. */
  stops: Point[]
  km: number
  unpavedKm: number
  hours: number
  maxElev: number | null
  sleep: Point | null
  /** Noches extra sin manejar en el lugar donde termina el día. */
  restDays: number
}

const startsNewDay = (p: Point) => p.kind === 'camp'

export function legHours(leg: Leg, s: Settings): number {
  if (!s.unpavedKmh || leg.unpavedKm === null) return leg.hours
  return Math.max(0, leg.hours - leg.unpavedHours) + leg.unpavedKm / s.unpavedKmh
}

export function legLitres(leg: Leg, s: Settings): number {
  const drive = Math.max(0, leg.km - leg.ferryKm)
  const rough = Math.min(drive, leg.unpavedKm ?? 0)
  return (s.kmL > 0 ? (drive - rough) / s.kmL : 0) + (s.kmLUnpaved > 0 ? rough / s.kmLUnpaved : 0)
}

export function routeLegs(trip: Trip): RouteLeg[] {
  const out: RouteLeg[] = []
  let day = 0
  for (let i = 1; i < trip.points.length; i++) {
    const from = trip.points[i - 1]
    const to = trip.points[i]
    if (i > 1 && startsNewDay(from)) day++
    const leg = trip.legs[legKey(from, to)]
    out.push({ from, to, index: i, day, leg: leg ?? straightLeg([[from.lon, from.lat], [to.lon, to.lat]], 'straight'), pending: !leg })
  }
  return out
}

export function addDays(iso: string, n: number): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? new Date(+m[1], +m[2] - 1, +m[3] + n) : null
}

export function tripDays(trip: Trip, legs = routeLegs(trip)): Day[] {
  const days: Day[] = []
  let offset = 0
  for (const l of legs) {
    let d = days[l.day]
    if (!d) {
      offset += days[l.day - 1]?.restDays ?? 0
      d = { number: l.day + 1 + offset, date: addDays(trip.startDate, l.day + offset), legs: [], stops: [], km: 0, unpavedKm: 0, hours: 0, maxElev: null, sleep: null, restDays: 0 }
      if (l.index === 1) d.stops.push(l.from)
      days.push(d)
    }
    d.legs.push(l)
    d.km += l.leg.km
    d.unpavedKm += l.leg.unpavedKm ?? 0
    d.hours += legHours(l.leg, trip.settings)
    for (const m of l.leg.elev) d.maxElev = Math.max(d.maxElev ?? m, m)
    if (l.to.kind !== 'via') d.stops.push(l.to)
    if (startsNewDay(l.to)) {
      d.sleep = l.to
      d.restDays = Math.max(0, l.to.nights - 1)
    }
  }
  return days
}

/** Días de viaje, contando los de descanso. */
export function countDays(days: Day[]): number {
  return days.reduce((n, d) => n + 1 + d.restDays, 0)
}

export interface FuelGap {
  from: Point
  to: Point
  km: number
  litres: number
}

/** Tramos entre cargas que gastan más que el estanque sin su reserva. Supone que se parte con el estanque lleno. */
export function fuelGaps(trip: Trip, legs = routeLegs(trip)): FuelGap[] {
  const s = trip.settings
  const usable = s.tank * (1 - s.reservePct / 100)
  const gaps: FuelGap[] = []
  if (usable <= 0 || !legs.length) return gaps
  let cur: FuelGap = { from: legs[0].from, to: legs[0].from, km: 0, litres: 0 }
  const close = () => {
    if (cur.litres > usable) gaps.push(cur)
  }
  for (const l of legs) {
    cur = { from: cur.from, to: l.to, km: cur.km + l.leg.km - l.leg.ferryKm, litres: cur.litres + legLitres(l.leg, s) }
    if (l.to.kind === 'fuel') {
      close()
      cur = { from: l.to, to: l.to, km: 0, litres: 0 }
    }
  }
  close()
  return gaps
}

export interface CostSummary {
  litres: number
  fuel: number
  planned: number
  actual: number
  perDay: number
  perPerson: number
  /** Monedas usadas sin tipo de cambio: sus gastos no están en el total. */
  missingRates: Currency[]
}

export function toClp(amount: number, currency: Currency, rates: Trip['rates']): number | null {
  if (currency === 'CLP') return amount
  return rates[currency] > 0 ? amount * rates[currency] : null
}

export function costs(trip: Trip, legs = routeLegs(trip), days = tripDays(trip, legs)): CostSummary {
  const litres = legs.reduce((n, l) => n + legLitres(l.leg, trip.settings), 0)
  const fuel = litres * trip.settings.fuelPrice
  let planned = fuel
  let actual = 0
  const missing = new Set<Currency>()
  for (const e of trip.expenses) {
    const p = toClp(e.planned, e.currency, trip.rates)
    if (p === null) {
      missing.add(e.currency)
      continue
    }
    planned += p
    actual += toClp(e.actual ?? 0, e.currency, trip.rates) ?? 0
  }
  return { litres, fuel, planned, actual, perDay: planned / Math.max(1, countDays(days)), perPerson: planned / Math.max(1, trip.settings.people), missingRates: [...missing] }
}

export function waterLitres(trip: Trip, days = tripDays(trip)): number {
  const s = trip.settings
  return Math.ceil(s.people * Math.max(1, countDays(days)) * s.waterPerDay * (1 + s.waterReservePct / 100))
}

/** Sube o baja una parada un lugar, saltando los puntos de paso. */
export function moveStop(points: Point[], id: string, dir: -1 | 1): Point[] {
  const i = points.findIndex((p) => p.id === id)
  let j = i + dir
  while (points[j]?.kind === 'via') j += dir
  if (i < 0 || !points[j]) return points
  const out = points.filter((p) => p.id !== id)
  out.splice(j, 0, points[i])
  return out
}

/** Invierte la ruta. El modo de cada tramo sigue a su tramo, no a su punto. */
export function reverse(points: Point[]): Point[] {
  return points
    .map((p, i) => {
      const next = points[i + 1]
      return { ...p, mode: next?.mode ?? 'road', geom: next?.geom && [...next.geom].reverse() }
    })
    .reverse()
}
