import { t, km } from '../i18n'
import type { RouteLeg } from '../lib/planner'
import { LEG_MODES, POINT_KINDS, type LegMode, type Point } from '../lib/types'
import { Field, Icon, IconButton, NumberInput } from './ui'

interface Props {
  points: Point[]
  legs: RouteLeg[]
  selected: Point | null
  mode: LegMode
  onMode: (m: LegMode) => void
  pointName: (p: Point) => string
  onSelect: (id: string | null) => void
  onPatch: (id: string, patch: Partial<Point>) => void
  onRemove: (id: string) => void
}

const ModeSelect = ({ value, onChange }: { value: LegMode; onChange: (m: LegMode) => void }) => (
  <select value={value} onChange={(e) => onChange(e.target.value as LegMode)}>
    {LEG_MODES.map((m) => <option key={m} value={m}>{t(`mode.${m}`)}</option>)}
  </select>
)

export default function MapPanel(props: Props) {
  const { points, selected, legs } = props
  if (selected) return <PointEditor {...props} point={selected} />
  if (!points.length) return <p className="empty">{t('map.empty')}</p>
  const rows: { p: Point; vias: number; km: number }[] = []
  let vias = 0
  let dist = 0
  points.forEach((p, i) => {
    if (i) dist += legs[i - 1].leg.km
    if (p.kind === 'via') vias++
    else {
      rows.push({ p, vias, km: dist })
      vias = 0
      dist = 0
    }
  })
  return (
    <>
      <Field label={t('map.nextMode')}><ModeSelect value={props.mode} onChange={props.onMode} /></Field>
      <ol className="stops">
        {rows.map(({ p, vias: n, km: d }, i) => (
          <li key={p.id}>
            {i > 0 && <p className="between">{km(d)}{n > 0 && `, ${t('point.vias', { n })}`}</p>}
            <button type="button" className="stop" onClick={() => props.onSelect(p.id)}>
              <span className={`badge kind-${p.kind}`}><Icon name={p.kind} /></span>
              <span className="stop-name">{props.pointName(p)}</span>
            </button>
          </li>
        ))}
      </ol>
      {points.length > 1 && <p className="hint">{t('map.dragHint')}</p>}
    </>
  )
}

function PointEditor({ point: p, points, legs, onPatch, onRemove, onSelect, pointName }: Props & { point: Point }) {
  const first = points[0].id === p.id
  const set = (patch: Partial<Point>) => onPatch(p.id, patch)
  const leg = legs.find((l) => l.to.id === p.id)
  return (
    <div className="editor">
      <header className="editor-head">
        <h2>{pointName(p)}</h2>
        <IconButton icon="x" label={t('close')} onClick={() => onSelect(null)} />
      </header>
      <Field label={t('point.name')}><input value={p.name} placeholder={pointName({ ...p, name: '' })} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label={t('point.kind')}>
        <select value={p.kind} onChange={(e) => set({ kind: e.target.value as Point['kind'] })}>
          {POINT_KINDS.map((k) => <option key={k} value={k}>{t(`kind.${k}`)}</option>)}
        </select>
      </Field>
      {!first && (
        <Field label={t('point.mode')} hint={p.geom ? t('point.imported') : leg && km(leg.leg.km)}>
          <ModeSelect value={p.mode} onChange={(mode) => set({ mode, geom: undefined })} />
        </Field>
      )}
      {p.kind === 'camp' && <Field label={t('point.nights')}><NumberInput value={p.nights} min={1} onChange={(n) => n && set({ nights: Math.round(n) })} /></Field>}
      {p.kind !== 'via' && (
        <>
          <Field label={t('point.booking')}>
            <select value={p.booking} onChange={(e) => set({ booking: e.target.value as Point['booking'] })}>
              {(['none', 'pending', 'done'] as const).map((b) => <option key={b} value={b}>{t(`booking.${b}`)}</option>)}
            </select>
          </Field>
          {p.booking === 'pending' && <Field label={t('point.bookBy')}><input type="date" value={p.bookBy} onChange={(e) => set({ bookBy: e.target.value })} /></Field>}
          <Field label={t('point.note')}><textarea rows={3} value={p.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        </>
      )}
      <button type="button" className="btn danger" onClick={() => onRemove(p.id)}>{t('delete')}</button>
    </div>
  )
}
