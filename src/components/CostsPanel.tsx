import { clp, km, litres, t } from '../i18n'
import type { CostSummary } from '../lib/planner'
import { uid } from '../lib/trip'
import { CURRENCIES, EXPENSE_CATEGORIES, type Currency, type Expense, type ExpenseCategory, type Settings, type Trip } from '../lib/types'
import { Field, Icon, IconButton, NumberInput } from './ui'

interface Props {
  trip: Trip
  summary: CostSummary
  totalKm: number
  onSettings: (s: Partial<Settings>) => void
  onPatch: (p: Partial<Trip>) => void
}

export default function CostsPanel({ trip, summary: c, totalKm, onSettings, onPatch }: Props) {
  const s = trip.settings
  const setting = (k: keyof Settings) => <NumberInput value={s[k]} onChange={(n) => onSettings({ [k]: n ?? 0 })} />
  const edit = (id: string, p: Partial<Expense>) => onPatch({ expenses: trip.expenses.map((e) => (e.id === id ? { ...e, ...p } : e)) })
  const used = CURRENCIES.filter((x): x is Exclude<Currency, 'CLP'> => x !== 'CLP' && trip.expenses.some((e) => e.currency === x))
  return (
    <>
      <dl className="totals">
        <div className="total-main"><dt>{t('costs.total')}</dt><dd>{clp(c.planned)}</dd></div>
        <div><dt>{t('costs.perDay')}</dt><dd>{clp(c.perDay)}</dd></div>
        <div><dt>{t('costs.perPerson')}</dt><dd>{clp(c.perPerson)}</dd></div>
        <div><dt>{t('costs.actual')}</dt><dd>{clp(c.actual)}</dd></div>
      </dl>
      {c.missingRates.map((cur) => <p key={cur} className="warn">{t('costs.noRate', { cur })}</p>)}
      <section>
        <h2>{t('costs.vehicle')}</h2>
        <p className="day-main">{clp(c.fuel)}<span>{t('costs.fuel', { l: litres(c.litres), km: km(totalKm) })}</span></p>
        {!s.fuelPrice && <p className="hint">{t('costs.noPrice')}</p>}
        <div className="grid2">
          <Field label={t('costs.price')}>{setting('fuelPrice')}</Field>
          <Field label={t('costs.people')}><NumberInput value={s.people} min={1} onChange={(n) => n && onSettings({ people: Math.round(n) })} /></Field>
          <Field label={t('costs.kmL')}>{setting('kmL')}</Field>
          <Field label={t('costs.kmLUnpaved')}>{setting('kmLUnpaved')}</Field>
          <Field label={t('costs.tank')}>{setting('tank')}</Field>
          <Field label={t('costs.reserve')}>{setting('reservePct')}</Field>
        </div>
      </section>
      <section>
        <h2>{t('costs.expenses')}</h2>
        {!trip.expenses.length && <p className="hint">{t('costs.empty')}</p>}
        <ul className="cards">
          {trip.expenses.map((e) => (
            <li key={e.id} className="expense">
              <input aria-label={t('costs.name')} placeholder={t('costs.name')} value={e.name} onChange={(x) => edit(e.id, { name: x.target.value })} />
              <IconButton icon="x" label={t('costs.deleteItem', { name: e.name })} onClick={() => onPatch({ expenses: trip.expenses.filter((x) => x.id !== e.id) })} />
              <div className="expense-row">
                <Field label={t('costs.category')}>
                  <select value={e.category} onChange={(x) => edit(e.id, { category: x.target.value as ExpenseCategory })}>
                    {EXPENSE_CATEGORIES.map((k) => <option key={k} value={k}>{t(`expense.${k}`)}</option>)}
                  </select>
                </Field>
                <Field label={t('costs.currency')}>
                  <select value={e.currency} onChange={(x) => edit(e.id, { currency: x.target.value as Currency })}>{CURRENCIES.map((k) => <option key={k}>{k}</option>)}</select>
                </Field>
                <Field label={t('costs.planned')}><NumberInput value={e.planned} onChange={(n) => edit(e.id, { planned: n ?? 0 })} /></Field>
                <Field label={t('costs.real')}><NumberInput value={e.actual} onChange={(n) => edit(e.id, { actual: n })} /></Field>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={() => onPatch({ expenses: [...trip.expenses, { id: uid(), category: 'other', name: '', planned: 0, actual: null, currency: 'CLP' }] })}><Icon name="plus" />{t('add')}</button>
        {used.map((cur) => (
          <Field key={cur} label={t('costs.rate', { cur })}><NumberInput value={trip.rates[cur]} onChange={(n) => onPatch({ rates: { ...trip.rates, [cur]: n ?? 0 } })} /></Field>
        ))}
      </section>
    </>
  )
}
