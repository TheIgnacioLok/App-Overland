import es from './es'

export type Key = keyof typeof es
/** Para sumar un idioma: copia es.ts, tradúcelo y agrégalo aquí. Lo que falte se muestra en español. */
const LANGUAGES: Record<string, Partial<Record<Key, string>>> = { es }
const LOCALES: Record<string, string> = { es: 'es-CL' }

const lang = navigator.language.slice(0, 2) in LANGUAGES ? navigator.language.slice(0, 2) : 'es'
const locale = LOCALES[lang] ?? lang
document.documentElement.lang = lang

/** Reemplaza {n} por su valor y {n:día|días} por la palabra que corresponde a esa cantidad. */
export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return (LANGUAGES[lang][key] ?? es[key]).replace(/\{(\w+)(?::([^|}]*)\|([^}]*))?\}/g, (_, k, one, many) =>
    one === undefined ? String(vars[k] ?? '') : Number(vars[k]) === 1 ? one : many)
}

const nf = (digits: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits })
export const num = (n: number, digits = 0) => nf(digits).format(n)
export const km = (n: number) => `${num(n, n < 10 ? 1 : 0)} km`
export const litres = (n: number) => `${num(n)} L`
export const clp = (n: number) => `$${num(Math.round(n))}`
export function hours(h: number): string {
  const m = Math.round(h * 60)
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`
}
export const date = (d: Date) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(d)
export function countries(codes: string[]): string {
  const names = new Intl.DisplayNames(locale, { type: 'region' })
  return new Intl.ListFormat(locale).format(codes.map((c) => names.of(c) ?? c))
}
