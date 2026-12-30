import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import { supabase } from '../lib/supabase'
import { formatMoney } from '../lib/money'

export type AllocMode = 'auto' | 'manual' | 'credit'
export type AllocPart = { item_id: string; amount: number }

type Row = { id: string; concept: string; remaining: number }

export function allocateError(message: string) {
  if (message.includes('exceeds_balance')) return 'A uno de los servicios le estás aplicando más de lo que falta.'
  if (message.includes('exceeds_amount')) return 'Lo repartido es más que el abono.'
  if (message.includes('request_not_pending')) return 'Este abono ya se resolvió.'
  if (message.includes('not_allowed')) return 'No tienes permiso para hacer esto.'
  return 'No pudimos guardar el reparto. Intenta de nuevo.'
}

// El planner decide a dónde va un dinero de la pareja. Abono nuevo: repartirlo solo (lo que vence
// antes) o dejarlo en el fondo sin asignar. Del fondo: destinarlo al servicio que necesite, o repartirlo solo.
export default function AllocateDialog(props: {
  open: boolean
  weddingId: string
  currency: string
  amount: number
  title: string
  /** Abono nuevo: repartir solo o dejarlo en el fondo. Si no (dinero del fondo): elegir servicios o repartir solo */
  allowCredit: boolean
  /** Servicios a los que iba el abono (auto reparte entre ellos); null = todos los del planner */
  itemIds: string[] | null
  confirmLabel: string
  onConfirm: (mode: AllocMode, allocation: AllocPart[] | null) => Promise<string | null>
  onClose: () => void
}) {
  const { open, weddingId, currency, amount, allowCredit, itemIds, onConfirm, onClose } = props
  const money = (n: number) => formatMoney(n, currency)
  const [rows, setRows] = useState<Row[]>([])
  const [mode, setMode] = useState<AllocMode>(allowCredit ? 'auto' : 'manual')
  const [parts, setParts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setMode(allowCredit ? 'auto' : 'manual')
    setParts({})
    setError(null)
    let cancelled = false
    ;(async () => {
      const { data: items } = await supabase
        .from('budget_items')
        .select('id, concept')
        .eq('wedding_id', weddingId)
        .eq('owner', 'planner')
        .eq('scope', 'wedding')
        .neq('pricing_model', 'open')
        .order('concept')
      const ids = (items ?? []).map((i) => i.id)
      const { data: totals } = ids.length
        ? await supabase.from('item_totals').select('id, couple_share, paid_by_couple').in('id', ids)
        : { data: [] }
      const left = new Map((totals ?? []).map((t) => [t.id, (t.couple_share ?? 0) - (t.paid_by_couple ?? 0)]))
      if (cancelled) return
      setRows(
        (items ?? [])
          .map((i) => ({ id: i.id, concept: i.concept, remaining: Math.max(left.get(i.id) ?? 0, 0) }))
          .filter((r) => r.remaining > 0.005),
      )
    })()
    return () => {
      cancelled = true
    }
  }, [open, weddingId])

  const autoRows = itemIds ? rows.filter((r) => itemIds.includes(r.id)) : rows
  const autoDue = autoRows.reduce((s, r) => s + r.remaining, 0)
  const manualTotal = rows.reduce((s, r) => s + (Number(parts[r.id]) || 0), 0)
  const overItem = rows.some((r) => (Number(parts[r.id]) || 0) > r.remaining + 0.005)
  const applied = mode === 'credit' ? 0 : mode === 'auto' ? Math.min(amount, autoDue) : manualTotal
  const leftover = Math.max(amount - applied, 0)
  const overTotal = mode === 'manual' && manualTotal > amount + 0.005
  const invalid =
    busy || overTotal || overItem || (mode === 'manual' && manualTotal <= 0) || (!allowCredit && applied <= 0)

  // Repartir lo que quede entre un servicio: lo que falte de él o lo que sobre del abono
  function fill(r: Row) {
    const others = manualTotal - (Number(parts[r.id]) || 0)
    const v = Math.max(Math.min(r.remaining, amount - others), 0)
    setParts({ ...parts, [r.id]: v > 0 ? String(Math.round(v * 100) / 100) : '' })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const allocation =
      mode === 'manual'
        ? rows.map((r) => ({ item_id: r.id, amount: Number(parts[r.id]) || 0 })).filter((p) => p.amount > 0)
        : null
    const err = await onConfirm(mode, allocation)
    setBusy(false)
    if (err) return setError(err)
    onClose()
  }

  const modes: { value: AllocMode; label: string }[] = allowCredit
    ? [
        { value: 'auto', label: 'Repartir solo' },
        { value: 'credit', label: 'Dejar en el fondo' },
      ]
    : [
        { value: 'manual', label: 'Elegir servicios' },
        { value: 'auto', label: 'Repartir solo' },
      ]

  return (
    <Modal open={open} onClose={onClose} title={props.title} subtitle={`${money(amount)} por aplicar`}>
      <form onSubmit={submit} className="modal-form">
        <div className="modal-body">
          {error && <p className="error">{error}</p>}
          <div className="segmented" role="radiogroup" aria-label="Cómo aplicarlo">
            {modes.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={mode === m.value}
                className={mode === m.value ? 'active' : ''}
                onClick={() => setMode(m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>

          {mode === 'auto' && (
            <p className="form-note">
              Se aplica a {itemIds ? 'los servicios de la cuenta' : 'tus servicios'}, primero lo que vence antes
              {autoRows.length === 0 ? ', pero ya no tienen saldo pendiente.' : ` (faltan ${money(autoDue)}).`}
            </p>
          )}
          {mode === 'credit' && (
            <p className="form-note">
              El abono queda registrado en el fondo de la pareja, sin asignar a ningún servicio. Lo destinas al que
              necesites cuando quieras.
            </p>
          )}
          {mode === 'manual' &&
            (rows.length === 0 ? (
              <p className="empty-hint">Tus servicios ya no tienen saldo pendiente.</p>
            ) : (
              <ul className="alloc-list">
                {rows.map((r) => (
                  <li key={r.id}>
                    <span>
                      <strong>{r.concept}</strong>
                      <small>
                        faltan {money(r.remaining)}{' '}
                        <button type="button" className="link" onClick={() => fill(r)}>
                          Aplicar lo que alcance
                        </button>
                      </small>
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      max={r.remaining}
                      value={parts[r.id] ?? ''}
                      onChange={(e) => setParts({ ...parts, [r.id]: e.target.value })}
                      aria-label={`Monto para ${r.concept}`}
                      placeholder="0"
                    />
                  </li>
                ))}
              </ul>
            ))}

          {overItem && <p className="form-note warning-note">Un servicio recibe más de lo que le falta.</p>}
          {overTotal && <p className="form-note warning-note">Lo repartido es más que {money(amount)}.</p>}
          {!overTotal && mode !== 'credit' && leftover > 0.005 && (
            <p className="form-note">
              {allowCredit
                ? `Quedan ${money(leftover)} en el fondo sin asignar.`
                : `Quedan ${money(leftover)} en el fondo para después.`}
            </p>
          )}
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" disabled={invalid}>
            {busy ? 'Guardando...' : props.confirmLabel}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
