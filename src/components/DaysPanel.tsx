import { countries, date, hours, km, litres, num, t } from '../i18n'
import { addDays, countDays, type Day, type FuelGap } from '../lib/planner'
import type { Point, Settings, Trip } from '../lib/types'
import { DAY_COLORS } from './MapView'
import { Field, Icon, IconButton, NumberInput } from './ui'

interface Props {
  trip: Trip
  days: Day[]
  gaps: FuelGap[]
  pointName: (p: Point) => string
  onStart: (iso: string) => void
  onSettings: (s: Partial<Settings>) => void
  onMove: (id: string, dir: -1 | 1) => void
  onSelect: (id: string) => void
}

export default function DaysPanel({ trip, days, gaps, pointName, onStart, onSettings, onMove, onSelect }: Props) {
  const s = trip.settings
  if (!days.length) return <p className="empty">{t('days.empty')}</p>
  const usable = s.tank * (1 - s.reservePct / 100)
  const stops = trip.points.filter((p) => p.kind !== 'via')
  return (
    <>
      <p className="lead">{t('days.total', { days: countDays(days), km: km(days.reduce((n, d) => n + d.km, 0)), h: hours(days.reduce((n, d) => n + d.hours, 0)) })}</p>
      <div className="grid2">
        <Field label={t('days.start')}><input type="date" value={trip.startDate} onChange={(e) => onStart(e.target.value)} /></Field>
        <Field label={t('days.maxHours')}><NumberInput value={s.maxHours} onChange={(n) => onSettings({ maxHours: n ?? 0 })} /></Field>
      </div>
      <Field label={t('days.unpavedKmh')} hint={t('days.unpavedHint')}><NumberInput value={s.unpavedKmh} onChange={(n) => onSettings({ unpavedKmh: n ?? 0 })} /></Field>
      {gaps.map((g) => <p key={g.to.id} className="warn">{t('warn.fuel', { from: pointName(g.from), to: pointName(g.to), l: litres(g.litres), tank: litres(usable) })}</p>)}
      {days.some((d) => d.legs.some((l) => l.leg.unpavedKm === null)) && <p className="hint">{t('days.surfaceUnknown')}</p>}
      <p className="hint">{t('days.surfaceNote')}</p>
      {!days.some((d) => d.sleep) && <p className="hint">{t('days.howto')}</p>}
      <ol className="days">
        {days.map((d, i) => {
          const abroad = [...new Set(d.legs.flatMap((l) => l.leg.countries))]
          const ferry = d.legs.reduce((n, l) => n + l.leg.ferryKm, 0)
          return (
            <li key={d.number} style={{ '--day': DAY_COLORS[i % 2] } as React.CSSProperties}>
              <h2>{t('days.day', { n: d.number })}{d.date && <span>{date(d.date)}</span>}</h2>
              <p className="day-main">{km(d.km)}<span>{hours(d.hours)}</span></p>
              <p className="day-sub">
                {[d.unpavedKm > 0.5 && t('days.unpaved', { km: km(d.unpavedKm) }), ferry > 0 && t('days.ferry', { km: km(ferry) }), d.maxElev !== null && t('days.maxElev', { m: num(d.maxElev) })].filter(Boolean).join(', ')}
              </p>
              {s.maxHours > 0 && d.hours > s.maxHours && <p className="warn">{t('warn.hours', { h: hours(d.hours), max: hours(s.maxHours) })}</p>}
              {abroad.length > 1 && <p className="warn">{t('warn.border', { countries: countries(abroad) })}</p>}
              <ul>
                {d.stops.map((p) => {
                  const by = addDays(p.bookBy, 0)
                  const n = stops.indexOf(p)
                  return (
                    <li key={p.id}>
                      <div className="day-stop">
                        <button type="button" className="stop" onClick={() => onSelect(p.id)}>
                          <span className={`badge kind-${p.kind}`}><Icon name={p.kind} /></span>
                          <span className="stop-name">{pointName(p)}</span>
                        </button>
                        <IconButton icon="up" label={t('point.up', { name: pointName(p) })} disabled={n === 0} onClick={() => onMove(p.id, -1)} />
                        <IconButton icon="down" label={t('point.down', { name: pointName(p) })} disabled={n === stops.length - 1} onClick={() => onMove(p.id, 1)} />
                      </div>
                      {p.booking === 'pending' && <p className="warn">{by ? t('warn.bookBy', { name: pointName(p), date: date(by) }) : t('warn.booking', { name: pointName(p) })}</p>}
                    </li>
                  )
                })}
              </ul>
              <p className="day-end">{d.sleep ? t('days.sleep', { name: pointName(d.sleep) }) : t('days.noSleep')}{d.restDays > 0 && `. ${t('days.rest', { n: d.restDays })}`}</p>
            </li>
          )
        })}
      </ol>
    </>
  )
}
