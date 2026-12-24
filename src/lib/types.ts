export const POINT_KINDS = ['via', 'stop', 'camp', 'fuel', 'ferry', 'border', 'park', 'sight'] as const
export type PointKind = (typeof POINT_KINDS)[number]

/** Cómo se llega a un punto desde el anterior. */
export const LEG_MODES = ['road', 'track', 'straight'] as const
export type LegMode = (typeof LEG_MODES)[number]

export type LonLat = [number, number]

export interface Point {
  id: string
  lat: number
  lon: number
  name: string
  kind: PointKind
  mode: LegMode
  note: string
  /** Noches que se duerme aquí. Solo vale para campamentos. */
  nights: number
  booking: 'none' | 'pending' | 'done'
  bookBy: string
  /** Trazado importado de un GPX para llegar a este punto. */
  geom?: LonLat[]
}

export interface Leg {
  coords: LonLat[]
  km: number
  hours: number
  ferryKm: number
  /** null cuando no se pudo saber el tipo de superficie. */
  unpavedKm: number | null
  unpavedHours: number
  /** Alturas en metros, repartidas a distancia pareja. */
  elev: number[]
  /** Códigos de los países por los que pasa. */
  countries: string[]
  status: 'ok' | 'straight' | 'offline' | 'noroute'
}

export const CURRENCIES = ['CLP', 'USD', 'ARS'] as const
export type Currency = (typeof CURRENCIES)[number]
export const EXPENSE_CATEGORIES = ['ferry', 'toll', 'park', 'lodging', 'food', 'spares', 'other'] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

export interface Expense {
  id: string
  category: ExpenseCategory
  name: string
  planned: number
  actual: number | null
  currency: Currency
}

export const PACK_CATEGORIES = ['vehicle', 'recovery', 'water', 'camp', 'kitchen', 'clothes', 'health', 'documents', 'other'] as const
export type PackCategory = (typeof PACK_CATEGORIES)[number]

export interface PackItem {
  id: string
  category: PackCategory
  name: string
  qty: number
  who: string
  done: boolean
}

export interface Settings {
  people: number
  maxHours: number
  tank: number
  reservePct: number
  kmL: number
  kmLUnpaved: number
  fuelPrice: number
  /** 0 usa la velocidad que estima el servicio de rutas. */
  unpavedKmh: number
  waterPerDay: number
  waterReservePct: number
}

export interface Trip {
  id: string
  name: string
  startDate: string
  points: Point[]
  legs: Record<string, Leg>
  settings: Settings
  rates: { USD: number; ARS: number }
  expenses: Expense[]
  packing: PackItem[]
  updatedAt: number
}
