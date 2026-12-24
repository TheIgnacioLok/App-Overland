import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import CostsPanel from './components/CostsPanel'
import DaysPanel from './components/DaysPanel'
import MapPanel from './components/MapPanel'
import MapView from './components/MapView'
import PackingPanel from './components/PackingPanel'
import Profile from './components/Profile'
import { download, FileButton, Icon, IconButton } from './components/ui'
import { countries, date, t } from './i18n'
import { fromGpx, toGpx } from './lib/gpx'
import { costs, countDays, fuelGaps, moveStop, reverse, routeLegs, tripDays, waterLitres } from './lib/planner'
import { legKey, routeLeg } from './lib/routing'
import { deleteTrip, loadTrips, saveTrip } from './lib/store'
import { makeBackup, newPoint, newTrip, parseBackup } from './lib/trip'
import type { LegMode, LonLat, Point, Settings, Trip } from './lib/types'

const TABS = ['map', 'days', 'costs', 'packing'] as const
type Tab = (typeof TABS)[number]
const LAST = 'app-overland:last'
const fileName = (s: string) => s.normalize('NFD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'viaje'

export default function App() {
  const [trips, setTrips] = useState<Trip[] | null>(null)
  const [id, setId] = useState('')
  useEffect(() => {
    const open = (list: Trip[]) => {
      const all = list.length ? list : [newTrip(t('trips.defaultName'))]
      setTrips(all)
      setId((all.find((x) => x.id === localStorage.getItem(LAST)) ?? all[0]).id)
    }
    loadTrips().then(open, () => open([]))
    navigator.storage?.persist?.().catch(() => {})
  }, [])
  const trip = trips?.find((x) => x.id === id)
  if (!trips || !trip) return null
  const open = (next: string) => {
    localStorage.setItem(LAST, next)
    setId(next)
  }
  return <Planner key={id} trip={trip} trips={trips} onOpen={open} onTrips={setTrips as (f: (ts: Trip[]) => Trip[]) => void} />
}

interface PlannerProps {
  trip: Trip
  trips: Trip[]
  onOpen: (id: string) => void
  onTrips: (f: (ts: Trip[]) => Trip[]) => void
}

function Planner({ trip, trips, onOpen, onTrips }: PlannerProps) {
  const [tab, setTab] = useState<Tab>('map')
  const [adding, setAdding] = useState(trip.points.length < 2)
  const [mode, setMode] = useState<LegMode>('road')
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<LonLat | null>(null)
  const [fit, setFit] = useState(0)
  const [notice, setNotice] = useState('')
  const [save, setSave] = useState<'saved' | 'saving' | 'saveError'>('saved')
  const [history, setHistory] = useState<{ past: Point[][]; future: Point[][] }>({ past: [], future: [] })
  const dialog = useRef<HTMLDialogElement>(null)

  const change = useCallback((f: (x: Trip) => Trip) => onTrips((ts) => ts.map((x) => (x.id === trip.id ? { ...f(x), updatedAt: Date.now() } : x))), [onTrips, trip.id])
  const patch = (p: Partial<Trip>) => change((x) => ({ ...x, ...p }))
  const settings = (p: Partial<Settings>) => change((x) => ({ ...x, settings: { ...x.settings, ...p } }))
  const setPoints = (points: Point[]) => {
    setHistory((h) => ({ past: [...h.past.slice(-49), trip.points], future: [] }))
    patch({ points })
  }
  const travel = (from: 'past' | 'future') => {
    const points = history[from].at(-1)
    if (!points) return
    const to = from === 'past' ? 'future' : 'past'
    setHistory({ ...history, [from]: history[from].slice(0, -1), [to]: [...history[to], trip.points] } as typeof history)
    setSelected(null)
    patch({ points })
  }
  const patchPoint = (pid: string, p: Partial<Point>) => {
    const points = trip.points.map((x) => (x.id === pid ? { ...x, ...p } : x))
    // Escribir un nombre o una nota no debe llenar el historial de deshacer.
    if ('name' in p || 'note' in p || 'bookBy' in p) patch({ points })
    else setPoints(points)
  }

  // Guardado automático
  const first = useRef(true)
  const unsaved = useRef<Trip | null>(null)
  const flush = useCallback(() => {
    const x = unsaved.current
    if (!x) return
    unsaved.current = null
    saveTrip(x).then(() => { if (!unsaved.current) setSave('saved') }, () => setSave('saveError'))
  }, [])
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    unsaved.current = trip
    setSave('saving')
    const timer = setTimeout(flush, 400)
    return () => clearTimeout(timer)
  }, [trip, flush])
  useEffect(() => {
    document.addEventListener('visibilitychange', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [flush])

  // Cálculo de los tramos que faltan
  const wanted = useRef(new Set<string>())
  const asked = useRef(new Set<string>())
  useEffect(() => {
    const pairs = trip.points.slice(1).map((to, i) => ({ from: trip.points[i], to, key: legKey(trip.points[i], to) }))
    wanted.current = new Set(pairs.map((p) => p.key))
    for (const { from, to, key } of pairs) {
      if (trip.legs[key] || asked.current.has(key)) continue
      asked.current.add(key)
      routeLeg(from, to, () => wanted.current.has(key)).then((leg) => {
        asked.current.delete(key)
        if (!leg) return
        // Un punto de paso queda donde lo dejó el servicio: sobre el camino.
        const [lon, lat] = leg.coords[leg.coords.length - 1]
        const snapped = { ...to, lat, lon }
        onTrips((ts) => ts.map((x) => {
          if (x.id !== trip.id) return x
          const points = x.points.map((p) => (p.id === to.id && p.lat === to.lat && p.lon === to.lon ? { ...p, lat, lon } : p))
          return { ...x, points, legs: { ...x.legs, [key]: leg, [legKey(from, snapped)]: leg } }
        }))
      })
    }
  }, [trip.points, trip.legs, trip.id, onTrips])
  const retry = useCallback(() => change((x) => ({ ...x, legs: Object.fromEntries(Object.entries(x.legs).filter(([, l]) => l.status !== 'offline')) })), [change])
  useEffect(() => {
    addEventListener('online', retry)
    return () => removeEventListener('online', retry)
  }, [retry])

  useEffect(() => {
    const keys = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || (e.target as Element).closest('input, textarea, select')) return
      e.preventDefault()
      travel(e.shiftKey ? 'future' : 'past')
    }
    addEventListener('keydown', keys)
    return () => removeEventListener('keydown', keys)
  })

  const legs = useMemo(() => routeLegs(trip), [trip.points, trip.legs])
  const days = useMemo(() => tripDays(trip, legs), [trip, legs])
  const gaps = useMemo(() => fuelGaps(trip, legs), [trip, legs])
  const summary = useMemo(() => costs(trip, legs, days), [trip, legs, days])
  const names = useMemo(() => {
    let n = 0
    return new Map(trip.points.map((p, i) => [p.id, p.kind === 'via' ? t('kind.via') : i === 0 ? t('point.start') : t('point.unnamed', { n: ++n + 1 })]))
  }, [trip.points])
  const pointName = useCallback((p: Point) => p.name || names.get(p.id) || t('kind.via'), [names])

  const pick = (pid: string | null) => {
    setSelected(pid)
    if (pid) setTab('map')
  }
  const importGpx = (text: string) => {
    try {
      const points = fromGpx(text)
      if (trip.points.length && !confirm(t('map.importReplace'))) return
      setPoints(points)
      setAdding(false)
      setFit((n) => n + 1)
      setNotice('')
    } catch {
      setNotice(t('map.badGpx'))
    }
  }
  const tabKeys = (e: KeyboardEvent) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!dir) return
    const next = TABS[(TABS.indexOf(tab) + dir + TABS.length) % TABS.length]
    setTab(next)
    document.getElementById(`tab-${next}`)?.focus()
  }

  const abroad = [...new Set(legs.flatMap((l) => l.leg.countries))]
  const routing = legs.some((l) => l.pending)
  const totalKm = legs.reduce((n, l) => n + l.leg.km, 0)

  return (
    <div className={`app on-${tab}`}>
      <header className="top">
        <button type="button" className="btn on-dark" onClick={() => dialog.current?.showModal()}>{t('trips.title')}</button>
        <input className="trip-name" aria-label={t('trips.name')} value={trip.name} onChange={(e) => patch({ name: e.target.value })} />
        <p className={save === 'saveError' ? 'save bad' : 'save'} role="status">{t(save)}</p>
      </header>

      <div className="tabs" role="tablist" aria-label={t('app.name')} onKeyDown={tabKeys}>
        {TABS.map((k) => (
          <button key={k} id={`tab-${k}`} type="button" role="tab" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}>{t(`tab.${k}`)}</button>
        ))}
      </div>

      <div className="stage">
        <div className="tools" role="toolbar" aria-label={t('tab.map')}>
          <button type="button" className="btn add-toggle" aria-pressed={adding} onClick={() => setAdding(!adding)}><Icon name="plus" />{t('map.add')}</button>
          <IconButton icon="undo" label={t('map.undo')} disabled={!history.past.length} onClick={() => travel('past')} />
          <IconButton icon="redo" label={t('map.redo')} disabled={!history.future.length} onClick={() => travel('future')} />
          <IconButton icon="flip" label={t('map.reverse')} disabled={trip.points.length < 2} onClick={() => setPoints(reverse(trip.points))} />
          <IconButton icon="fit" label={t('map.fit')} disabled={!trip.points.length} onClick={() => setFit((n) => n + 1)} />
        </div>
        <div className="map-notes" role="status">
          {routing && <p>{t('map.routing')}</p>}
          {!routing && legs.some((l) => l.leg.status === 'offline') && <p className="bad">{t('map.offline')} <button type="button" onClick={retry}>{t('map.retry')}</button></p>}
          {!routing && legs.some((l) => l.leg.status === 'noroute') && <p className="bad">{t('map.noroute')}</p>}
          {!routing && abroad.length > 1 && <p className="bad">{t('warn.border', { countries: countries(abroad) })}</p>}
        </div>
        <MapView
          points={trip.points} legs={legs} adding={adding} selected={selected} hover={hover} fitKey={String(fit)} pointName={pointName}
          onAdd={(lat, lon, name) => setPoints([...trip.points, newPoint(lat, lon, { name, mode })])}
          onInsert={(index, lat, lon) => {
            const next = trip.points[index]
            const points = [...trip.points]
            points.splice(index, 0, newPoint(lat, lon, { kind: 'via', mode: next.mode }))
            setPoints(points)
          }}
          onMove={(pid, lat, lon) => patchPoint(pid, { lat, lon })}
          onSelect={pick}
        />
        <Profile legs={legs} onHover={setHover} />
      </div>

      <main className="panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        <div className="panel-in" key={tab}>
          {tab === 'map' && (
            <>
              <MapPanel points={trip.points} legs={legs} selected={trip.points.find((p) => p.id === selected) ?? null} mode={mode} onMode={setMode} pointName={pointName} onSelect={setSelected} onPatch={patchPoint}
                onRemove={(pid) => { setSelected(null); setPoints(trip.points.filter((p) => p.id !== pid)) }} />
              {!selected && (
                <div className="row files">
                  <FileButton label={t('map.importGpx')} accept=".gpx,application/gpx+xml" onText={importGpx} />
                  <button type="button" className="btn" disabled={trip.points.length < 2 || routing} onClick={() => download(`${fileName(trip.name)}.gpx`, toGpx({ ...trip, points: trip.points.map((p) => ({ ...p, name: pointName(p) })) }), 'application/gpx+xml')}>{t('map.exportGpx')}</button>
                </div>
              )}
              {notice && <p className="warn" role="alert">{notice}</p>}
            </>
          )}
          {tab === 'days' && <DaysPanel trip={trip} days={days} gaps={gaps} pointName={pointName} onStart={(startDate) => patch({ startDate })} onSettings={settings} onMove={(pid, dir) => setPoints(moveStop(trip.points, pid, dir))} onSelect={pick} />}
          {tab === 'costs' && <CostsPanel trip={trip} summary={summary} totalKm={totalKm} onSettings={settings} onPatch={patch} />}
          {tab === 'packing' && <PackingPanel trip={trip} water={waterLitres(trip, days)} days={Math.max(1, countDays(days))} onSettings={settings} onPacking={(packing) => patch({ packing })} />}
        </div>
      </main>

      <TripsDialog ref={dialog} trip={trip} trips={trips} onOpen={onOpen} onTrips={onTrips} />
    </div>
  )
}

function TripsDialog({ ref, trip, trips, onOpen, onTrips }: PlannerProps & { ref: React.RefObject<HTMLDialogElement | null> }) {
  const [message, setMessage] = useState('')
  const add = (list: Trip[]) => {
    onTrips((ts) => [...list, ...ts])
    list.forEach((x) => void saveTrip(x))
  }
  const go = (next: string) => {
    ref.current?.close()
    onOpen(next)
  }
  const remove = (x: Trip) => {
    if (!confirm(t('trips.confirmDelete', { name: x.name }))) return
    void deleteTrip(x.id)
    onTrips((ts) => ts.filter((y) => y.id !== x.id))
  }
  return (
    <dialog ref={ref} className="trips" aria-labelledby="trips-title" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
      <div className="trips-in">
        <header className="editor-head"><h2 id="trips-title">{t('trips.title')}</h2><IconButton icon="x" label={t('close')} onClick={() => ref.current?.close()} /></header>
        <ul>
          {trips.map((x) => (
            <li key={x.id}>
              <button type="button" className="trip-open" onClick={() => go(x.id)} aria-current={x.id === trip.id}>
                <strong>{x.name || t('trips.defaultName')}</strong>
                <span>{t('trips.summary', { points: x.points.filter((p) => p.kind !== 'via').length, date: date(new Date(x.updatedAt)) })}</span>
              </button>
              {x.id === trip.id ? <span className="hint">{t('trips.open')}</span> : <button type="button" className="btn danger" onClick={() => remove(x)}>{t('delete')}</button>}
            </li>
          ))}
        </ul>
        <div className="row">
          <button type="button" className="btn primary" onClick={() => { const x = newTrip(t('trips.defaultName')); add([x]); go(x.id) }}><Icon name="plus" />{t('trips.new')}</button>
          <button type="button" className="btn" onClick={() => download('respaldo-overland.json', makeBackup(trips), 'application/json')}>{t('trips.backup')}</button>
          <FileButton label={t('trips.restore')} accept=".json,application/json" onText={(text) => {
            try {
              const list = parseBackup(text)
              add(list)
              setMessage(t('trips.restored', { n: list.length }))
            } catch {
              setMessage(t('trips.badBackup'))
            }
          }} />
        </div>
        {message && <p className="hint" role="status">{message}</p>}
      </div>
    </dialog>
  )
}
