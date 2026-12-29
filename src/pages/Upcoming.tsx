import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { CalendarCheck, Check, Lock, Plane } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { uploadDocument } from '../lib/documents'
import { FilePicker } from '../components/Documents'
import { daysUntil, todayISO } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { dateParts, daysLabel, itemLink, loadUpcoming, urgency } from '../lib/upcoming'
import type { PayerType, UpcomingRow } from '../lib/upcoming'
import ConfirmDialog from '../components/ConfirmDialog'
import { LocksCard } from '../components/Locks'
import type { WeddingContext } from './WeddingLayout'

type Filter = 'all' | PayerType

export default function Upcoming() {
  const { wedding, access, live } = useOutletContext<WeddingContext>()
  // Cada lado registra los pagos de sus propios gastos (la base no deja tocar los del otro)
  const canMark = (r: UpcomingRow) => !r.owner || r.owner === access.role
  const [rows, setRows] = useState<UpcomingRow[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  // Vencimiento que se está marcando como pagado (modal de confirmación)
  const [confirming, setConfirming] = useState<UpcomingRow | null>(null)
  const [paidOn, setPaidOn] = useState(todayISO())
  const [busy, setBusy] = useState(false)
  // Con planner, los pagos de la pareja a servicios del planner llevan comprobante
  const [receipt, setReceipt] = useState<File | null>(null)
  const needsReceipt = (r: UpcomingRow) => access.role === 'couple' && !!wedding.planner_id && r.fromPlanner
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadUpcoming(wedding).then(({ rows, error }) => {
      if (error) setError(error)
      else setRows(rows)
    })
  }, [wedding, reloadKey, live])

  function askMarkPaid(row: UpcomingRow) {
    setError(null)
    setPaidOn(todayISO())
    setReceipt(null)
    setConfirming(row)
  }

  async function markPaid() {
    if (!confirming) return
    const row = confirming
    if (needsReceipt(row) && !receipt)
      return setError('Sube el comprobante del pago para que tu planner lo pueda confirmar.')
    setError(null)
    setBusy(true)
    const { data, error } = row.paymentId
      ? await supabase.from('payments').update({ paid_on: paidOn }).eq('id', row.paymentId).select('id').single()
      : await supabase
          .from('payments')
          .insert({
            wedding_id: wedding.id,
            item_id: row.itemId,
            kind: 'liquidacion',
            amount: row.amount,
            due_date: row.due,
            paid_on: paidOn,
            payer_type: row.payerType,
            paid_by: row.payerType === 'third_party' ? row.payerName : null,
          })
          .select('id')
          .single()
    let failed = error?.message ?? null
    if (!failed && receipt && data) {
      try {
        await uploadDocument(receipt, {
          weddingId: wedding.id,
          itemId: row.itemId,
          paymentId: data.id,
          kind: 'receipt',
        })
      } catch (err) {
        failed = `El pago se registró, pero el comprobante no: ${err instanceof Error ? err.message : 'error al subir'}. Súbelo desde el gasto.`
        setReloadKey((k) => k + 1)
      }
    }
    setBusy(false)
    if (failed) setError(failed)
    else {
      setConfirming(null)
      setReloadKey((k) => k + 1)
    }
  }

  const sumOf = (f: Filter) => rows.filter((r) => f === 'all' || r.payerType === f).reduce((s, r) => s + r.amount, 0)
  const visible = rows.filter((r) => filter === 'all' || r.payerType === filter)
  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'Todos' },
    { value: 'couple', label: 'Pareja' },
    { value: 'third_party', label: 'Terceros' },
  ]

  return (
    <div className="upcoming-page">
      {error && !confirming && <p className="error">{error}</p>}

      {/* Con planner: las fechas de cierre también son fechas límite */}
      <LocksCard />

      <ConfirmDialog
        open={confirming !== null}
        title="Marcar como pagado"
        subtitle={confirming?.concept}
        confirmLabel="Sí, ya se pagó"
        busy={busy}
        error={error}
        onConfirm={markPaid}
        onClose={() => setConfirming(null)}
      >
        {confirming && (
          <>
            <dl className="confirm-summary">
              <dt>Pagó</dt>
              <dd>{confirming.payerType === 'couple' ? 'La pareja' : (confirming.payerName ?? 'Un tercero')}</dd>
              <dt>Monto</dt>
              <dd>{formatMoney(confirming.amount, wedding.currency)}</dd>
            </dl>
            <label>
              Fecha de pago
              <input type="date" required max={todayISO()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </label>
            {needsReceipt(confirming) && (
              <div className="receipt-field">
                <span className="field-label">Comprobante (obligatorio)</span>
                <FilePicker file={receipt} onChange={setReceipt} label="Subir comprobante" />
              </div>
            )}
          </>
        )}
      </ConfirmDialog>

      {rows.length > 0 && (
        <div className="page-head">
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
                <Link to={itemLink(wedding.id, r)} className="upcoming-concept" title="Ver el gasto">
                  {r.concept}
                </Link>
                <span className="upcoming-tags">
                  <span className={`badge ${r.payerType === 'couple' ? 'badge-couple' : 'badge-third-party'}`}>
                    {r.payerType === 'couple' ? 'Pareja' : (r.payerName ?? 'Tercero')}
                  </span>
                  {r.honeymoon && (
                    <span className="badge badge-neutral">
                      <Plane size={12} aria-hidden /> Luna de miel
                    </span>
                  )}
                </span>
              </div>

              <div className="upcoming-amount">
                <strong>{formatMoney(r.amount, wedding.currency)}</strong>
                <span className={`upcoming-days ${status}`}>{daysLabel(days)}</span>
              </div>

              {canMark(r) ? (
                <button type="button" className="secondary btn-icon" onClick={() => askMarkPaid(r)}>
                  <Check size={16} /> Marcar pagado
                </button>
              ) : (
                <span className="upcoming-managed">
                  <Lock size={14} aria-hidden />
                  {access.role === 'planner'
                    ? 'Lo registra la pareja'
                    : `Lo registra ${access.plannerName ?? 'tu planner'}`}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {rows.length === 0 && (
        <section className="card empty-state">
          <div className="icon-bubble icon-gold">
            <CalendarCheck size={22} />
          </div>
          <h3>Nada pendiente por ahora</h3>
          <p className="card-caption">
            Aquí aparecen los pagos agendados y las liquidaciones de los gastos con fecha límite.
          </p>
        </section>
      )}
      {rows.length > 0 && visible.length === 0 && <p className="empty-hint">Nada pendiente en este filtro.</p>}
    </div>
  )
}
