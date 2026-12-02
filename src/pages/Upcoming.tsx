import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { daysUntil, liquidationDate, todayISO } from '../lib/dates'
import type { WeddingContext } from './WeddingLayout'

type PayerType = 'couple' | 'third_party'
type Filter = 'all' | PayerType

type Row = {
  key: string
  itemId: string
  paymentId: string | null // null = liquidación calculada (aún no registrada)
  concept: string
  amount: number
  due: string
  payerType: PayerType
  payerName: string | null
}

const SOON_DAYS = 30

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(amount)
}

function dateParts(d: string) {
  const date = new Date(`${d}T00:00:00`)
  return {
    day: date.getDate(),
    month: date.toLocaleDateString('es-MX', { month: 'short' }).replace('.', ''),
    year: date.getFullYear(),
  }
}

function daysLabel(days: number) {
  if (days < 0) return `Vencido hace ${-days} ${-days === 1 ? 'día' : 'días'}`
  if (days === 0) return 'Vence hoy'
  if (days === 1) return 'Vence mañana'
  return `En ${days} días`
}

function urgency(days: number) {
  if (days < 0) return 'overdue'
  if (days <= SOON_DAYS) return 'soon'
  return 'ok'
}

export default function Upcoming() {
  const { wedding } = useOutletContext<WeddingContext>()
  const [rows, setRows] = useState<Row[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      const [itemsRes, totalsRes, paymentsRes] = await Promise.all([
        supabase
          .from('budget_items')
          .select('id, concept, covered_by, settle_days_before_event')
          .eq('wedding_id', wedding.id),
        supabase
          .from('item_totals')
          .select('id, couple_share, covered, paid_by_couple, paid_by_third_party')
          .eq('wedding_id', wedding.id),
        supabase.from('payments').select('*').eq('wedding_id', wedding.id).is('paid_on', null),
      ])
      const err = itemsRes.error ?? totalsRes.error ?? paymentsRes.error
      if (err) return setError(err.message)

      const items = itemsRes.data ?? []
      const totals = new Map((totalsRes.data ?? []).map((t) => [t.id, t]))
      const pending = paymentsRes.data ?? []
      const itemById = new Map(items.map((i) => [i.id, i]))

      // 1) Pagos agendados explícitamente (sin pagar, con fecha)
      const result: Row[] = pending
        .filter((p) => p.due_date)
        .map((p) => ({
          key: p.id,
          itemId: p.item_id,
          paymentId: p.id,
          concept: itemById.get(p.item_id)?.concept ?? '',
          amount: p.amount,
          due: p.due_date!,
          payerType: p.payer_type === 'third_party' ? 'third_party' : 'couple',
          payerName: p.paid_by,
        }))

      // 2) Liquidación calculada por "liquidar N días antes", separada en pareja / tercero
      for (const item of items) {
        const due = liquidationDate(item.settle_days_before_event, wedding.event_date)
        if (!due) continue
        const itemPending = pending.filter((p) => p.item_id === item.id)
        if (itemPending.some((p) => p.kind === 'liquidacion')) continue
        const t = totals.get(item.id)
        const scheduled = (type: PayerType) =>
          itemPending.filter((p) => p.payer_type === type).reduce((sum, p) => sum + p.amount, 0)

        const coupleLeft = (t?.couple_share ?? 0) - (t?.paid_by_couple ?? 0) - scheduled('couple')
        const thirdLeft = (t?.covered ?? 0) - (t?.paid_by_third_party ?? 0) - scheduled('third_party')

        const base = { itemId: item.id, paymentId: null, concept: item.concept, due }
        if (coupleLeft > 0)
          result.push({ ...base, key: `liq-c-${item.id}`, amount: coupleLeft, payerType: 'couple', payerName: null })
        if (thirdLeft > 0)
          result.push({
            ...base,
            key: `liq-t-${item.id}`,
            amount: thirdLeft,
            payerType: 'third_party',
            payerName: item.covered_by,
          })
      }

      result.sort((a, b) => a.due.localeCompare(b.due))
      setRows(result)
    }
    load()
  }, [wedding.id, wedding.event_date, reloadKey])

  async function markPaid(row: Row) {
    const who = row.payerType === 'couple' ? 'la pareja' : (row.payerName ?? 'un tercero')
    if (!confirm(`¿Registrar que ${who} pagó ${formatMoney(row.amount, wedding.currency)} de ${row.concept} hoy?`))
      return

    setBusyKey(row.key)
    const today = todayISO()
    const { error } = row.paymentId
      ? await supabase.from('payments').update({ paid_on: today }).eq('id', row.paymentId)
      : await supabase.from('payments').insert({
          wedding_id: wedding.id,
          item_id: row.itemId,
          kind: 'liquidacion',
          amount: row.amount,
          due_date: row.due,
          paid_on: today,
          payer_type: row.payerType,
          paid_by: row.payerType === 'third_party' ? row.payerName : null,
        })
    setBusyKey(null)
    if (error) setError(error.message)
    else setReloadKey((k) => k + 1)
  }

  const sumOf = (f: Filter) => rows.filter((r) => f === 'all' || r.payerType === f).reduce((s, r) => s + r.amount, 0)
  const visible = rows.filter((r) => filter === 'all' || r.payerType === filter)
  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'Todos' },
    { value: 'couple', label: 'Novios' },
    { value: 'third_party', label: 'Terceros' },
  ]

  return (
    <div className="upcoming-page">
      <h2>Próximos vencimientos</h2>
      {error && <p className="error">{error}</p>}

      {rows.length > 0 && (
        <div className="chips">
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              className={`chip ${filter === f.value ? 'active' : ''}`}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
              <span className="chip-amount">{formatMoney(sumOf(f.value), wedding.currency)}</span>
            </button>
          ))}
        </div>
      )}

      <ul className="upcoming-list">
        {visible.map((r) => {
          const days = daysUntil(r.due)
          const status = urgency(days)
          const { day, month, year } = dateParts(r.due)
          return (
            <li key={r.key} className={`upcoming-item ${status}`}>
              <div className="date-tile">
                <span className="date-tile-month">{month}</span>
                <span className="date-tile-day">{day}</span>
                <span className="date-tile-year">{year}</span>
              </div>

              <div className="upcoming-main">
                <span className="upcoming-concept">{r.concept}</span>
                <span className={`badge ${r.payerType === 'couple' ? 'badge-couple' : 'badge-third-party'}`}>
                  {r.payerType === 'couple' ? 'Pareja' : (r.payerName ?? 'Tercero')}
                </span>
              </div>

              <div className="upcoming-amount">
                <strong>{formatMoney(r.amount, wedding.currency)}</strong>
                <span className={`upcoming-days ${status}`}>{daysLabel(days)}</span>
              </div>

              <button
                type="button"
                className="secondary"
                disabled={busyKey === r.key}
                onClick={() => markPaid(r)}
              >
                ✓ Marcar pagado
              </button>
            </li>
          )
        })}
      </ul>
      {visible.length === 0 && (
        <p className="empty-hint">
          {rows.length === 0 ? 'No hay vencimientos pendientes. 🎉' : 'Nada pendiente en este filtro.'}
        </p>
      )}
    </div>
  )
}
