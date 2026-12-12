import { useCallback, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useOutletContext } from 'react-router-dom'
import { CircleCheck, Pencil, Plane, TriangleAlert } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { daysUntil, formatDate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import ExpenseBoard from '../components/ExpenseBoard'
import type { ItemTotal } from '../components/ExpenseBoard'
import HoneymoonTasks from '../components/HoneymoonTasks'
import Modal from '../components/Modal'
import type { WeddingContext } from './WeddingLayout'

type TripInput = { destination: string; start: string; end: string; budget: string }

// "12 nov – 20 nov 2027 · 8 noches · faltan 340 días"
function tripDates(start: string | null, end: string | null) {
  if (!start) return null
  const parts = [end ? `${formatDate(start)} – ${formatDate(end)}` : formatDate(start)]
  if (end) {
    const nights = Math.round((new Date(`${end}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime()) / 86_400_000)
    if (nights > 0) parts.push(`${nights} ${nights === 1 ? 'noche' : 'noches'}`)
  }
  const days = daysUntil(start)
  if (days > 1) parts.push(`faltan ${days} días`)
  else if (days === 1) parts.push('salen mañana')
  else if (days === 0) parts.push('¡salen hoy!')
  else if (end && daysUntil(end) >= 0) parts.push('¡buen viaje!')
  return parts.join(' · ')
}

export default function Honeymoon() {
  const { wedding, access, reloadWedding } = useOutletContext<WeddingContext>()
  const [totals, setTotals] = useState<ItemTotal[] | null>(null)
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState<TripInput>({ destination: '', start: '', end: '', budget: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const onTotals = useCallback((t: ItemTotal[]) => setTotals(t), [])

  const money = (n: number) => formatMoney(n, wedding.currency)
  const budget = wedding.honeymoon_budget ?? 0
  const committed = (totals ?? []).reduce((s, t) => s + (t.couple_share ?? 0), 0)
  const paid = (totals ?? []).reduce((s, t) => s + (t.paid_by_couple ?? 0), 0)
  const gifted = (totals ?? []).reduce((s, t) => s + (t.covered ?? 0), 0)
  const margin = budget - committed
  const dates = tripDates(wedding.honeymoon_start, wedding.honeymoon_end)
  const hasInfo = !!(wedding.honeymoon_destination || wedding.honeymoon_start || budget)

  // La luna de miel es solo de la pareja
  if (access.role !== 'couple') return <Navigate to={`/weddings/${wedding.id}`} replace />

  function openEdit() {
    setError(null)
    setInput({
      destination: wedding.honeymoon_destination ?? '',
      start: wedding.honeymoon_start ?? '',
      end: wedding.honeymoon_end ?? '',
      budget: wedding.honeymoon_budget?.toString() ?? '',
    })
    setEditing(true)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const { error } = await supabase
      .from('wedding_private')
      .update({
        honeymoon_destination: input.destination.trim() || null,
        honeymoon_start: input.start || null,
        honeymoon_end: input.end || null,
        honeymoon_budget: input.budget ? Number(input.budget) : null,
      })
      .eq('wedding_id', wedding.id)
    setSaving(false)
    if (error) return setError(error.message)
    setEditing(false)
    reloadWedding()
  }

  return (
    <div className="honeymoon-page">
      <section className="card trip-card">
        <header className="card-head">
          <div className="icon-bubble icon-gold">
            <Plane size={20} />
          </div>
          <div>
            <h3>{wedding.honeymoon_destination || 'Luna de miel'}</h3>
            <p className="card-caption">{dates ?? 'Presupuesto aparte de la boda'}</p>
          </div>
          <button type="button" className="secondary btn-icon btn-sm" onClick={openEdit}>
            <Pencil size={16} /> {hasInfo ? 'Editar viaje' : 'Datos del viaje'}
          </button>
        </header>

        {budget > 0 && <Meter value={committed} max={budget} danger={margin < 0} />}

        <div className="mini-stats">
          <div className="mini-stat">
            <span>Presupuesto</span>
            <strong>{budget > 0 ? money(budget) : '—'}</strong>
          </div>
          <div className="mini-stat">
            <span>Comprometido</span>
            <strong>{money(committed)}</strong>
          </div>
          <div className="mini-stat">
            <span>Pagado</span>
            <strong>{money(paid)}</strong>
          </div>
          {gifted > 0 && (
            <div className="mini-stat">
              <span>Lo cubren otros</span>
              <strong>{money(gifted)}</strong>
            </div>
          )}
        </div>

        {budget > 0 ? (
          <div className="card-foot">
            <span>
              Por pagar <strong>{money(Math.max(committed - paid, 0))}</strong>
            </span>
            <span className={`status ${margin < 0 ? 'status-danger' : 'status-ok'}`}>
              {margin < 0 ? <TriangleAlert size={16} /> : <CircleCheck size={16} />}
              {margin < 0 ? `Se pasan por ${money(-margin)}` : `Margen: ${money(margin)}`}
            </span>
          </div>
        ) : (
          <p className="card-caption">Agrega un presupuesto para ver cuánto les queda.</p>
        )}
      </section>

      <div className="honeymoon-grid">
        <ExpenseBoard scope="honeymoon" onTotals={onTotals} />
        <HoneymoonTasks weddingId={wedding.id} />
      </div>

      <Modal open={editing} onClose={() => setEditing(false)} title="Datos del viaje">
        <form onSubmit={save} className="modal-form">
          <div className="modal-body">
            <div className="form-grid">
              <label className="span-2">
                Destino
                <input
                  value={input.destination}
                  onChange={(e) => setInput({ ...input, destination: e.target.value })}
                  placeholder="Ciudad o país"
                  maxLength={80}
                />
              </label>
              <label>
                Salida
                <input type="date" value={input.start} onChange={(e) => setInput({ ...input, start: e.target.value })} />
              </label>
              <label>
                Regreso
                <input
                  type="date"
                  value={input.end}
                  min={input.start || undefined}
                  onChange={(e) => setInput({ ...input, end: e.target.value })}
                />
              </label>
              <label className="span-2">
                Presupuesto del viaje
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={input.budget}
                  onChange={(e) => setInput({ ...input, budget: e.target.value })}
                  placeholder="Lo que planean gastar de su bolsa"
                />
              </label>
            </div>
            <p className="field-hint">Es aparte del presupuesto de la boda.</p>
            {error && <p className="error">{error}</p>}
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setEditing(false)}>
              Cancelar
            </button>
            <button type="submit" disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </footer>
        </form>
      </Modal>
    </div>
  )
}

function Meter({ value, max, danger }: { value: number; max: number; danger: boolean }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0
  return (
    <div className="progress">
      <div className={`progress-fill ${danger ? 'fill-danger' : 'fill-couple'}`} style={{ width: `${pct}%` }} />
    </div>
  )
}
