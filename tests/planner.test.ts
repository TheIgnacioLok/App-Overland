import { describe, expect, it } from 'vitest'
import { along, decodePolyline, encodePolyline, haversine, simplify } from '../src/lib/geo'
import { toGpx } from '../src/lib/gpx'
import { costs, countDays, fuelGaps, moveStop, reverse, tripDays, waterLitres } from '../src/lib/planner'
import { chunks, importedLine, legKey } from '../src/lib/routing'
import { applyTemplate, makeBackup, newPoint, newTrip, parseBackup } from '../src/lib/trip'
import type { Leg, LonLat, Point, Trip } from '../src/lib/types'

const leg = (km: number, over: Partial<Leg> = {}): Leg => ({ coords: [[-70, -30], [-70, -31]], km, hours: km / 50, ferryKm: 0, unpavedKm: 0, unpavedHours: 0, elev: [], countries: [], status: 'ok', ...over })

/** Un viaje con un tramo entre cada par de puntos. */
function trip(kinds: Partial<Point>[], legs: Leg[]): Trip {
  const x = newTrip('Prueba')
  x.points = kinds.map((k, i) => newPoint(-30 - i, -70, { name: `P${i}`, ...k }))
  legs.forEach((l, i) => { x.legs[legKey(x.points[i], x.points[i + 1])] = l })
  return x
}

describe('días', () => {
  it('corta el viaje en cada campamento y corre las fechas con los descansos', () => {
    const x = trip([{}, { kind: 'camp', nights: 3 }, { kind: 'via' }, { kind: 'camp' }, {}], [leg(100), leg(50), leg(60), leg(70, { elev: [10, 4410] })])
    x.startDate = '2027-01-30'
    const d = tripDays(x)
    expect(d.map((y) => y.km)).toEqual([100, 110, 70])
    expect(d.map((y) => y.number)).toEqual([1, 4, 5])
    expect(d.map((y) => y.date?.getDate())).toEqual([30, 2, 3])
    expect(d[1].stops.map((p) => p.name)).toEqual(['P3'])
    expect(d[2].maxElev).toBe(4410)
    expect(countDays(d)).toBe(5)
  })
  it('no parte un día vacío cuando la partida es un campamento', () => {
    expect(tripDays(trip([{ kind: 'camp' }, {}], [leg(100)]))).toHaveLength(1)
  })
  it('usa la velocidad propia en ripio solo si está definida', () => {
    const x = trip([{}, {}], [leg(100, { hours: 2, unpavedKm: 40, unpavedHours: 1 })])
    expect(tripDays(x)[0].hours).toBe(2)
    x.settings.unpavedKmh = 20
    expect(tripDays(x)[0].hours).toBe(3)
  })
})

describe('combustible y costos', () => {
  it('avisa solo en el tramo entre cargas que no alcanza, sin contar la barcaza', () => {
    const x = trip([{}, { kind: 'fuel' }, {}, {}], [leg(500), leg(400), leg(400, { ferryKm: 50 })])
    x.settings = { ...x.settings, tank: 70, reservePct: 10, kmL: 10 }
    const gaps = fuelGaps(x)
    expect(gaps).toHaveLength(1)
    expect([gaps[0].from.name, gaps[0].to.name, gaps[0].litres]).toEqual(['P1', 'P3', 75])
  })
  it('suma bencina por superficie y gastos en otra moneda', () => {
    const x = trip([{}, {}], [leg(100, { unpavedKm: 40 })])
    x.settings = { ...x.settings, kmL: 10, kmLUnpaved: 8, fuelPrice: 1000, people: 2 }
    x.expenses = [
      { id: 'a', category: 'ferry', name: '', planned: 10, actual: 12, currency: 'USD' },
      { id: 'b', category: 'food', name: '', planned: 5000, actual: null, currency: 'CLP' },
    ]
    expect(costs(x)).toMatchObject({ litres: 11, fuel: 11000, planned: 16000, missingRates: ['USD'] })
    x.rates.USD = 900
    expect(costs(x)).toMatchObject({ planned: 25000, actual: 10800, perPerson: 12500, missingRates: [] })
  })
  it('calcula el agua por persona y día con reserva', () => {
    const x = trip([{}, { kind: 'camp' }, {}], [leg(1), leg(1)])
    expect(waterLitres(x)).toBe(15) // 2 personas, 2 días, 3 L, 20 %
  })
})

describe('puntos', () => {
  const via = newPoint(0, 0, { id: 'v', kind: 'via' })
  const [a, b, c] = ['a', 'b', 'c'].map((id, i) => newPoint(i, i, { id }))
  it('mueve una parada saltando los puntos de paso', () => {
    expect(moveStop([a, via, b, c], 'b', -1).map((p) => p.id)).toEqual(['b', 'a', 'v', 'c'])
    expect(moveStop([a, via, b, c], 'a', 1).map((p) => p.id)).toEqual(['v', 'b', 'a', 'c'])
    expect(moveStop([a, b], 'b', 1).map((p) => p.id)).toEqual(['a', 'b'])
  })
  it('al invertir, el modo se queda con su tramo', () => {
    const r = reverse([a, { ...b, mode: 'track' }, { ...c, mode: 'straight' }])
    expect(r.map((p) => [p.id, p.mode])).toEqual([['c', 'road'], ['b', 'straight'], ['a', 'track']])
  })
  it('descarta el trazado importado si se mueve un extremo', () => {
    const to = { ...b, geom: [[0, 0], [0.5, 0.2], [1, 1]] as LonLat[] }
    expect(importedLine(a, to)).toHaveLength(3)
    expect(importedLine({ ...a, lat: 0.1 }, to)).toBeUndefined()
  })
})

describe('geometría y archivos', () => {
  const line: LonLat[] = [[-71.692, -38.852], [-71.476449, -38.92416], [-71.44, -39.137]]
  it('codifica y decodifica sin pérdida', () => expect(decodePolyline(encodePolyline(line))).toEqual(line))
  it('mide y recorre la línea', () => {
    expect(haversine([-70, -30], [-70, -31])).toBeCloseTo(111.2, 0)
    expect(along([[0, 0], [0, 2]], 0.5)[1]).toBeCloseTo(1)
  })
  it('simplifica rectas y conserva curvas', () => {
    expect(simplify([[0, 0], [0.5, 0], [1, 0]])).toHaveLength(2)
    expect(simplify([[0, 0], [0.5, 0.1], [1, 0]])).toHaveLength(3)
  })
  it('parte las líneas largas sin perder puntos ni pasarse de los límites', () => {
    const long = Array.from({ length: 400 }, (_, i): LonLat => [-70, -20 - i / 100])
    const parts = chunks(long, 180, 150)
    expect(parts.every((p) => p.length <= 150 && haversine(p[0], p[p.length - 1]) <= 180)).toBe(true)
    expect([long[0], ...parts.flatMap((p) => p.slice(1))]).toEqual(long)
  })
  it('escapa los nombres en el GPX', () => {
    const x = trip([{ name: 'A <b> & "c"' }, {}], [leg(1)])
    expect(toGpx(x)).toContain('A &#60;b&#62; &#38; &#34;c&#34;')
  })
  it('el respaldo conserva el viaje y rechaza otros archivos', () => {
    const x = trip([{ kind: 'camp', nights: 2, note: 'agua' }, { mode: 'track' }], [leg(1)])
    x.packing = applyTemplate(applyTemplate([], 'weekend'), 'altiplano')
    const [y] = parseBackup(makeBackup([x]))
    expect(y.points.map((p) => [p.kind, p.nights, p.note, p.mode])).toEqual([['camp', 2, 'agua', 'road'], ['stop', 1, '', 'track']])
    expect(new Set(y.packing.map((p) => p.name)).size).toBe(y.packing.length)
    expect(() => parseBackup('{"a":1}')).toThrow()
  })
})
