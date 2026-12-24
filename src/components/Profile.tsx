import { useMemo, useState, type PointerEvent } from 'react'
import { km, num, t } from '../i18n'
import { along } from '../lib/geo'
import type { RouteLeg } from '../lib/planner'
import type { LonLat } from '../lib/types'
import { DAY_COLORS } from './MapView'

const W = 1000
const H = 100

export default function Profile({ legs, onHover }: { legs: RouteLeg[]; onHover: (c: LonLat | null) => void }) {
  const [at, setAt] = useState<number | null>(null)
  const data = useMemo(() => {
    let start = 0
    const parts = legs.map((l) => {
      const n = l.leg.elev.length
      const p = { l, start, end: start + l.leg.km, pts: n > 1 ? l.leg.elev.map((m, i) => ({ km: start + (l.leg.km * i) / (n - 1), m })) : [] }
      start = p.end
      return p
    })
    const all = parts.flatMap((p) => p.pts)
    const lo = all.reduce((a, p) => Math.min(a, p.m), Infinity)
    const hi = all.reduce((a, p) => Math.max(a, p.m), -Infinity)
    return { parts, total: start, all, lo, hi }
  }, [legs])
  if (!legs.length) return null
  const { parts, total, all, lo, hi } = data
  if (!all.length || !total) return <div className="profile profile-empty">{t('map.noElev')}</div>

  const x = (k: number) => (k / total) * W
  const y = (m: number) => H - 6 - ((m - lo) / Math.max(50, hi - lo)) * (H - 16)
  const cur = at === null ? null : all.reduce((a, b) => (Math.abs(b.km - at) < Math.abs(a.km - at) ? b : a))

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const k = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total
    setAt(k)
    const p = parts.find((q) => k <= q.end) ?? parts[parts.length - 1]
    onHover(along(p.l.leg.coords, p.l.leg.km ? (k - p.start) / p.l.leg.km : 0))
  }
  const leave = () => {
    setAt(null)
    onHover(null)
  }
  return (
    <figure className="profile">
      <figcaption>{cur ? `${km(cur.km)}: ${num(cur.m)} m` : t('map.profileRange', { lo: num(lo), hi: num(hi) })}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t('map.profileRange', { lo: num(lo), hi: num(hi) })} onPointerMove={move} onPointerDown={move} onPointerLeave={leave}>
        {parts.map((p) => p.pts.length > 0 && (
          <g key={p.l.to.id} fill={DAY_COLORS[p.l.day % 2]} stroke={DAY_COLORS[p.l.day % 2]}>
            <path stroke="none" fillOpacity="0.22" d={`M${x(p.start)} ${H}L${p.pts.map((q) => `${x(q.km).toFixed(1)} ${y(q.m).toFixed(1)}`).join('L')}L${x(p.end)} ${H}Z`} />
            <path fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" d={`M${p.pts.map((q) => `${x(q.km).toFixed(1)} ${y(q.m).toFixed(1)}`).join('L')}`} />
          </g>
        ))}
        {at !== null && <line x1={x(at)} x2={x(at)} y1="0" y2={H} stroke="#16302c" vectorEffect="non-scaling-stroke" />}
      </svg>
    </figure>
  )
}
