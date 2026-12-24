import { useState, type ReactNode } from 'react'
import type { PointKind } from '../lib/types'

const PATHS: Record<PointKind | 'undo' | 'redo' | 'flip' | 'fit' | 'plus' | 'up' | 'down' | 'x', string> = {
  via: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  stop: 'M8 2a4.5 4.5 0 0 0-4.5 4.5C3.500 10 8 14 8 14s4.500-4 4.500-7.500A4.500 4.500 0 0 0 8 2zm0 3a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3z',
  camp: 'M8 2.500 1.500 13.500h4.700L8 9.800l1.800 3.700h4.700z',
  fuel: 'M3 2.500h6.500V7h1.200c.8 0 1.300.6 1.300 1.300V11a.6.6 0 0 0 1.200 0V6.200L11.400 4.400l.9-.9 2.200 2.300V11a1.900 1.900 0 0 1-3.800 0V8.300H9.500v5.200H3zM4.500 4v2.500H8V4z',
  ferry: 'M7 1.500h2V3h2.500v3.200L14 7l-1.500 4H3.500L2 7l2.500-.8V3H7zM6 4.500v1.200L8 5l2 .7V4.500zM2 12.300c1.200 0 1.200.9 2.400.9s1.200-.9 2.400-.9 1.200.9 2.400.9 1.200-.9 2.400-.9 1.200.9 2.400.9v1.300c-1.200 0-1.200-.9-2.400-.9s-1.200.9-2.400.9-1.200-.9-2.400-.9-1.200.9-2.400.9-1.200-.9-2.400-.9z',
  border: 'M2 5h2V3h1.500v2h5V3H12v2h2v4h-2v4.500h-1.500V9h-5v4.500H4V9H2zm2 1.300L3.200 7.700h1.900l.8-1.400zm4 0-.8 1.400h1.900l.8-1.400z',
  park: 'M8 1.500 4 7h1.700L3 11h4.200v3h1.600v-3H13l-2.700-4H12z',
  sight: 'M1 13 6 4l2.600 4.500L10 6.500l5 6.500z',
  undo: 'M6 2 2 6l4 4V7h3.500a2.500 2.500 0 0 1 0 5H6v1.500h3.500a4 4 0 0 0 0-8H6z',
  redo: 'm10 2 4 4-4 4V7H6.500a2.500 2.500 0 0 0 0 5H10v1.500H6.500a4 4 0 0 1 0-8H10z',
  flip: 'M5 2 1.500 5.500 5 9V6.300h6V4.700H5zm6 5v2.700H5v1.600h6V14l3.500-3.500z',
  fit: 'M2 2h4.500v1.500h-3v3H2zm7.500 0H14v4.500h-1.500v-3h-3zM2 9.500h1.500v3h3V14H2zm10.500 0H14V14H9.500v-1.500h3z',
  plus: 'M7.200 2.500h1.600v4.700h4.700v1.600H8.800v4.700H7.200V8.800H2.500V7.200h4.700z',
  up: 'm8 4 5 6H3z', down: 'm8 12 5-6H3z',
  x: 'm4 2.900 4 4 4-4L13.100 4l-4 4 4 4-1.100 1.100-4-4-4 4L2.900 12l4-4-4-4z',
}
export type IconName = keyof typeof PATHS
export const iconPath = (name: IconName) => PATHS[name]
export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

export function IconButton({ icon, label, onClick, disabled }: { icon: IconName; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} onClick={onClick} disabled={disabled}><Icon name={icon} /></button>
  )
}

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
)

/** Acepta coma o punto decimal y no borra lo que la persona está escribiendo. */
export function NumberInput({ value, onChange, label, min = 0 }: { value: number | null; onChange: (n: number | null) => void; label?: string; min?: number }) {
  const show = value === null ? '' : String(value).replace('.', ',')
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="text" inputMode="decimal" className="num" aria-label={label} value={draft ?? show}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const text = e.target.value
        setDraft(text)
        if (!text.trim()) return onChange(null)
        const n = Number(text.replace(',', '.'))
        if (Number.isFinite(n) && n >= min) onChange(n)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

export function FileButton({ label, accept, onText }: { label: string; accept: string; onText: (text: string) => void }) {
  return (
    <label className="btn">
      {label}
      <input type="file" accept={accept} className="sr-only" onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (f) onText(await f.text())
      }} />
    </label>
  )
}

export function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
