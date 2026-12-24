import { useState } from 'react'
import { litres, t } from '../i18n'
import { applyTemplate, TEMPLATES, uid } from '../lib/trip'
import { PACK_CATEGORIES, type PackCategory, type PackItem, type Settings, type Trip } from '../lib/types'
import { Field, Icon, IconButton, NumberInput } from './ui'

interface Props {
  trip: Trip
  water: number
  days: number
  onSettings: (s: Partial<Settings>) => void
  onPacking: (p: PackItem[]) => void
}

export default function PackingPanel({ trip, water, days, onSettings, onPacking }: Props) {
  const [name, setName] = useState('')
  const [category, setCategory] = useState<PackCategory>('camp')
  const list = trip.packing
  const s = trip.settings
  const edit = (id: string, p: Partial<PackItem>) => onPacking(list.map((i) => (i.id === id ? { ...i, ...p } : i)))
  return (
    <>
      <section className="water">
        <p className="lead">{t('pack.water', { l: litres(water).replace(' L', '') })}</p>
        <p className="hint">{t('pack.waterDetail', { people: s.people, days })}</p>
        <div className="grid2">
          <Field label={t('pack.perDay')}><NumberInput value={s.waterPerDay} onChange={(n) => onSettings({ waterPerDay: n ?? 0 })} /></Field>
          <Field label={t('pack.reserve')}><NumberInput value={s.waterReservePct} onChange={(n) => onSettings({ waterReservePct: n ?? 0 })} /></Field>
        </div>
      </section>
      <section>
        <h2>{t('pack.templates')}</h2>
        <div className="row">
          {(Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).map((k) => <button type="button" className="btn" key={k} onClick={() => onPacking(applyTemplate(list, k))}>{t(`template.${k}`)}</button>)}
        </div>
      </section>
      <form className="add-item" onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        onPacking([...list, { id: uid(), category, name: name.trim(), qty: 1, who: '', done: false }])
        setName('')
      }}>
        <Field label={t('pack.name')}><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('costs.category')}>
          <select value={category} onChange={(e) => setCategory(e.target.value as PackCategory)}>{PACK_CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}</select>
        </Field>
        <button className="btn"><Icon name="plus" />{t('add')}</button>
      </form>
      {list.length ? <p className="lead">{t('pack.progress', { done: list.filter((i) => i.done).length, total: list.length })}</p> : <p className="empty">{t('pack.empty')}</p>}
      {PACK_CATEGORIES.filter((c) => list.some((i) => i.category === c)).map((c) => (
        <section key={c}>
          <h2>{t(`cat.${c}`)}</h2>
          <ul className="pack">
            {list.filter((i) => i.category === c).map((i) => (
              <li key={i.id} className={i.done ? 'done' : ''}>
                <label><input type="checkbox" checked={i.done} onChange={(e) => edit(i.id, { done: e.target.checked })} /><span>{i.name}</span></label>
                <NumberInput label={`${t('pack.qty')}: ${i.name}`} value={i.qty} onChange={(n) => edit(i.id, { qty: n ?? 1 })} />
                <input className="who" aria-label={`${t('pack.who')}: ${i.name}`} placeholder={t('pack.who')} value={i.who} onChange={(e) => edit(i.id, { who: e.target.value })} />
                <IconButton icon="x" label={t('pack.deleteItem', { name: i.name })} onClick={() => onPacking(list.filter((x) => x.id !== i.id))} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}
