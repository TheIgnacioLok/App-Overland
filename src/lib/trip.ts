import {
  CURRENCIES, EXPENSE_CATEGORIES, LEG_MODES, PACK_CATEGORIES, POINT_KINDS,
  type Expense, type PackCategory, type PackItem, type Point, type Settings, type Trip,
} from './types'

export const uid = () => crypto.randomUUID()

export const DEFAULT_SETTINGS: Settings = {
  people: 2,
  maxHours: 6,
  tank: 70,
  reservePct: 15,
  kmL: 10,
  kmLUnpaved: 8,
  fuelPrice: 0,
  unpavedKmh: 0,
  waterPerDay: 3,
  waterReservePct: 20,
}

export function newPoint(lat: number, lon: number, over: Partial<Point> = {}): Point {
  return { id: uid(), lat, lon, name: '', kind: 'stop', mode: 'road', note: '', nights: 1, booking: 'none', bookBy: '', ...over }
}

export function newTrip(name: string): Trip {
  return {
    id: uid(), name, startDate: '', points: [], legs: {}, settings: { ...DEFAULT_SETTINGS },
    rates: { USD: 0, ARS: 0 }, expenses: [], packing: [], updatedAt: Date.now(),
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const one = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d)

/** Completa y limpia un viaje que viene de un archivo. Las rutas se vuelven a calcular. */
export function normalizeTrip(raw: unknown): Trip {
  const r = obj(raw)
  const base = newTrip(str(r.name) || 'Viaje importado')
  const settings = { ...DEFAULT_SETTINGS }
  for (const k of Object.keys(settings) as (keyof Settings)[]) settings[k] = Math.max(0, num(obj(r.settings)[k], settings[k]))
  const points = arr(r.points)
    .filter((p) => Math.abs(num(p.lat, 999)) <= 90 && Math.abs(num(p.lon, 999)) <= 180)
    .map((p) => {
      const geom = Array.isArray(p.geom)
        ? p.geom.filter((c): c is [number, number] => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]))
        : undefined
      return newPoint(num(p.lat), num(p.lon), {
        name: str(p.name), note: str(p.note), bookBy: str(p.bookBy), nights: Math.max(1, num(p.nights, 1)),
        kind: one(p.kind, POINT_KINDS, 'stop'), mode: one(p.mode, LEG_MODES, 'road'),
        booking: one(p.booking, ['none', 'pending', 'done'] as const, 'none'), ...(geom?.length ? { geom } : {}),
      })
    })
  const expenses: Expense[] = arr(r.expenses).map((e) => ({
    id: uid(), name: str(e.name), category: one(e.category, EXPENSE_CATEGORIES, 'other'), currency: one(e.currency, CURRENCIES, 'CLP'),
    planned: num(e.planned), actual: typeof e.actual === 'number' ? num(e.actual) : null,
  }))
  const packing: PackItem[] = arr(r.packing).map((p) => ({
    id: uid(), name: str(p.name), category: one(p.category, PACK_CATEGORIES, 'other'), qty: num(p.qty, 1), who: str(p.who), done: p.done === true,
  }))
  return {
    ...base, startDate: /^\d{4}-\d{2}-\d{2}$/.test(str(r.startDate)) ? str(r.startDate) : '', points, settings, expenses, packing,
    rates: { USD: num(obj(r.rates).USD), ARS: num(obj(r.rates).ARS) },
  }
}

export function parseBackup(text: string): Trip[] {
  const data = obj(JSON.parse(text))
  if (data.app !== 'app-overland' || !Array.isArray(data.trips)) throw new Error('formato')
  return data.trips.map(normalizeTrip)
}

export function makeBackup(trips: Trip[]): string {
  return JSON.stringify({ app: 'app-overland', version: 1, trips: trips.map(({ legs: _legs, ...t }) => t) })
}

type Template = [PackCategory, string, number?][]
const BASE: Template = [
  ['vehicle', 'Revisar neumáticos, presión y repuesto'], ['vehicle', 'Revisar frenos'], ['vehicle', 'Revisar suspensión y fugas'],
  ['vehicle', 'Revisar luces y batería'], ['vehicle', 'Revisar aceite y refrigerante'],
  ['recovery', 'Compresor'], ['recovery', 'Manómetro'], ['recovery', 'Kit para pinchazos'], ['recovery', 'Pala'],
  ['recovery', 'Eslinga y grilletes', 2], ['recovery', 'Gata'], ['recovery', 'Cables para batería'], ['recovery', 'Fusibles y herramientas'],
  ['health', 'Botiquín'], ['health', 'Extintor'], ['health', 'Bloqueador solar'],
  ['documents', 'Licencia de conducir'], ['documents', 'Padrón, permiso y seguro del vehículo'], ['documents', 'Mapa en papel'],
  ['camp', 'Carpa'], ['camp', 'Saco de dormir'], ['camp', 'Linterna frontal'], ['kitchen', 'Cocinilla y gas'], ['kitchen', 'Bolsas para basura'],
]
export const TEMPLATES = {
  weekend: BASE,
  altiplano: [...BASE, ['vehicle', 'Bidón de combustible certificado'], ['clothes', 'Ropa en capas para frío nocturno'], ['clothes', 'Gorro y lentes de sol'], ['health', 'Remedios indicados para la altura'], ['recovery', 'Planchas para arena', 2], ['recovery', 'Comunicador satelital'], ['documents', 'Cédula o pasaporte para la frontera']] as Template,
  patagonia: [...BASE, ['vehicle', 'Bidón de combustible certificado'], ['clothes', 'Chaqueta y pantalón impermeables'], ['clothes', 'Botas para agua'], ['camp', 'Toldo y vientos firmes'], ['vehicle', 'Segundo neumático de repuesto'], ['documents', 'Reservas de barcazas impresas'], ['documents', 'Efectivo']] as Template,
}

/** Agrega la plantilla sin repetir lo que ya está en la lista. */
export function applyTemplate(list: PackItem[], name: keyof typeof TEMPLATES): PackItem[] {
  const have = new Set(list.map((i) => i.name.toLowerCase()))
  return [...list, ...TEMPLATES[name].filter(([, n]) => !have.has(n.toLowerCase())).map(([category, n, qty = 1]) => ({ id: uid(), category, name: n, qty, who: '', done: false }))]
}
