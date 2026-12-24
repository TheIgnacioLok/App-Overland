import {
  GeoJSONSource, Map as MapLibre, Marker, NavigationControl, ScaleControl, LngLatBounds, setWorkerUrl,
  type MapMouseEvent, type MapTouchEvent, type LayerSpecification,
} from 'maplibre-gl'
import type * as GeoJSON from 'geojson'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import type { RouteLeg } from '../lib/planner'
import type { LonLat, Point } from '../lib/types'
import { iconPath } from './ui'

setWorkerUrl(workerUrl)

const STYLE = 'https://tiles.openfreemap.org/styles/liberty'
export const DAY_COLORS = ['#b3124a', '#4a2c8f'] as const

interface Props {
  points: Point[]
  legs: RouteLeg[]
  adding: boolean
  selected: string | null
  hover: LonLat | null
  fitKey: string
  pointName: (p: Point) => string
  onAdd: (lat: number, lon: number, name: string) => void
  onInsert: (index: number, lat: number, lon: number) => void
  onMove: (id: string, lat: number, lon: number) => void
  onSelect: (id: string) => void
}

const line = (coordinates: LonLat[], properties = {}): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } })
const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features })

export default function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre>(null)
  const markers = useRef(new Map<string, Marker>())
  const hoverMarker = useRef<Marker>(null)
  const live = useRef(props)
  live.current = props
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    const m = new MapLibre({ container: box.current!, style: STYLE, center: [-71, -36], zoom: 3.8, attributionControl: { compact: true } })
    map.current = m
    if (import.meta.env.DEV) Object.assign(window, { __map: m })
    m.addControl(new NavigationControl(), 'top-right')
    m.addControl(new ScaleControl(), 'bottom-left')
    m.on('error', () => { if (!m.isStyleLoaded() && !m.getSource('route')) setError(true) })
    m.on('load', () => {
      setError(false)
      setUpLayers(m)
      setReady(true)
    })

    let drag: { index: number; from: LonLat; to: LonLat; start: { x: number; y: number }; moved: boolean } | null = null
    let ignoreClickUntil = 0
    const draw = (features: GeoJSON.Feature[]) => m.getSource<GeoJSONSource>('drag')?.setData(collection(features))
    const grab = (e: (MapMouseEvent | MapTouchEvent) & { features?: GeoJSON.Feature[] }) => {
      if ('points' in e && e.points.length > 1) return
      if ('button' in e.originalEvent && e.originalEvent.button !== 0) return
      const leg = live.current.legs.find((l) => l.index === e.features?.[0]?.properties?.index)
      if (!leg) return
      e.preventDefault()
      drag = { index: leg.index, from: [leg.from.lon, leg.from.lat], to: [leg.to.lon, leg.to.lat], start: e.point, moved: false }
    }
    const pull = (e: MapMouseEvent | MapTouchEvent) => {
      if (!drag) return
      if (Math.hypot(e.point.x - drag.start.x, e.point.y - drag.start.y) > 6) drag.moved = true
      if (drag.moved) draw([line([drag.from, [e.lngLat.lng, e.lngLat.lat], drag.to])])
    }
    const drop = (e: MapMouseEvent | MapTouchEvent) => {
      if (!drag) return
      const d = drag
      drag = null
      draw([])
      ignoreClickUntil = Date.now() + 400
      if (d.moved) live.current.onInsert(d.index, e.lngLat.lat, e.lngLat.lng)
    }
    m.on('mousedown', 'route-hit', grab)
    m.on('touchstart', 'route-hit', grab)
    m.on('mousemove', pull)
    m.on('touchmove', pull)
    m.on('mouseup', drop)
    m.on('touchend', drop)
    m.on('touchcancel', () => { drag = null; draw([]) })
    m.on('mouseenter', 'route-hit', () => { m.getCanvas().style.cursor = 'grab' })
    m.on('mouseleave', 'route-hit', () => { m.getCanvas().style.cursor = '' })
    m.on('click', (e) => {
      if (!live.current.adding || Date.now() < ignoreClickUntil) return
      live.current.onAdd(e.lngLat.lat, e.lngLat.lng, nearestPlace(m, e))
    })
    const pins = markers.current
    return () => {
      pins.clear()
      m.remove()
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    map.current!.getSource<GeoJSONSource>('route')!.setData(collection(props.legs.map((l) =>
      line(l.leg.coords, { index: l.index, color: DAY_COLORS[l.day % 2], guess: l.pending || l.leg.status !== 'ok' }))))
  }, [ready, props.legs])

  useEffect(() => {
    const m = map.current!
    const gone = new Set(markers.current.keys())
    props.points.forEach((p) => {
      gone.delete(p.id)
      let mk = markers.current.get(p.id)
      if (!mk) {
        const el = document.createElement('button')
        el.type = 'button'
        el.addEventListener('click', (e) => {
          e.stopPropagation()
          live.current.onSelect(p.id)
        })
        mk = new Marker({ element: el, draggable: true }).setLngLat([p.lon, p.lat]).addTo(m)
        mk.on('dragend', () => {
          const { lat, lng } = markers.current.get(p.id)!.getLngLat()
          live.current.onMove(p.id, lat, lng)
        })
        markers.current.set(p.id, mk)
      }
      mk.setLngLat([p.lon, p.lat])
      const el = mk.getElement()
      for (const c of ['pin-via', 'pin-stop', 'pin-on']) el.classList.remove(c)
      el.classList.add('pin', p.kind === 'via' ? 'pin-via' : 'pin-stop')
      if (p.id === props.selected) el.classList.add('pin-on')
      el.setAttribute('aria-label', t('point.edit', { name: props.pointName(p) }))
      el.title = props.pointName(p)
      el.innerHTML = p.kind === 'via' ? '' : `<svg viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd"><path d="${iconPath(p.kind)}"/></svg>`
    })
    for (const id of gone) {
      markers.current.get(id)!.remove()
      markers.current.delete(id)
    }
  }, [props.points, props.selected, props.pointName])

  useEffect(() => {
    hoverMarker.current?.remove()
    if (!props.hover) return
    const el = document.createElement('div')
    el.className = 'hover-dot'
    hoverMarker.current = new Marker({ element: el }).setLngLat(props.hover).addTo(map.current!)
  }, [props.hover])

  useEffect(() => {
    const pts = live.current.points
    if (!ready || !pts.length) return
    const b = new LngLatBounds()
    pts.forEach((p) => b.extend([p.lon, p.lat]))
    live.current.legs.forEach((l) => l.leg.coords.forEach((c) => b.extend(c)))
    map.current!.fitBounds(b, { padding: 56, maxZoom: 13, duration: 0 })
  }, [ready, props.fitKey])

  return (
    <>
      <div ref={box} className={props.adding ? 'map adding' : 'map'} role="region" aria-label={t('map.route')} />
      {error && <p className="map-error" role="alert">{t('map.loadError')}</p>}
    </>
  )
}

function nearestPlace(m: MapLibre, e: MapMouseEvent): string {
  const r = 28
  const found = m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]])
    .find((f) => (f.sourceLayer === 'place' || f.sourceLayer === 'poi') && f.properties.name && !['country', 'state', 'continent'].includes(f.properties.class))
  return String(found?.properties['name:es'] ?? found?.properties.name ?? '')
}

function setUpLayers(m: MapLibre) {
  const layers = m.getStyle().layers
  for (const l of layers) {
    if (l.type !== 'symbol' || !JSON.stringify(l.layout?.['text-field'] ?? '').includes('"name')) continue
    m.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:es'], ['get', 'name:latin'], ['get', 'name']])
  }
  // Las huellas y senderos son lo que más importa aquí, y el estilo original casi no los muestra.
  const firstLabel = layers.find((l) => l.type === 'symbol')?.id
  const source = (layers.find((l) => 'source-layer' in l && l['source-layer'] === 'transportation') as { source: string } | undefined)?.source
  if (source) {
    const wide = ['interpolate', ['linear'], ['zoom'], 10, 1, 14, 2.4, 18, 5]
    const base = { type: 'line', source, 'source-layer': 'transportation', minzoom: 9 }
    m.addLayer({ ...base, id: 'overland-tracks', filter: ['==', ['get', 'class'], 'track'], paint: { 'line-color': '#8a4a12', 'line-width': wide, 'line-dasharray': [3, 1.2] } } as LayerSpecification, firstLabel)
    m.addLayer({ ...base, id: 'overland-paths', filter: ['==', ['get', 'class'], 'path'], paint: { 'line-color': '#8a4a12', 'line-opacity': 0.7, 'line-width': 1.2, 'line-dasharray': [1, 2] } } as LayerSpecification, firstLabel)
  }
  m.addSource('route', { type: 'geojson', data: collection([]) })
  m.addSource('drag', { type: 'geojson', data: collection([]) })
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const
  m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: round, paint: { 'line-color': '#fff', 'line-width': 8 } })
  m.addLayer({ id: 'route-line', type: 'line', source: 'route', filter: ['!', ['get', 'guess']], layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 4.5 } })
  m.addLayer({ id: 'route-guess', type: 'line', source: 'route', filter: ['get', 'guess'], paint: { 'line-color': ['get', 'color'], 'line-width': 3.5, 'line-dasharray': [1.6, 1.4] } })
  m.addLayer({ id: 'route-hit', type: 'line', source: 'route', paint: { 'line-color': '#000', 'line-opacity': 0.01, 'line-width': 26 } })
  m.addLayer({ id: 'drag-line', type: 'line', source: 'drag', layout: round, paint: { 'line-color': '#0d5f55', 'line-width': 3, 'line-dasharray': [1, 2] } })
}
