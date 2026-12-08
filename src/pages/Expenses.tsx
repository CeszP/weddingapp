import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { ChevronDown, CircleCheck, Clock, Pencil, Plus, Receipt, Trash2, TriangleAlert } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDate, liquidationDate, todayISO } from '../lib/dates'
import { formatMoney } from '../lib/money'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import type { Database } from '../lib/database.types'
import type { WeddingContext } from './WeddingLayout'

type BudgetItem = Database['public']['Tables']['budget_items']['Row']
type Payment = Database['public']['Tables']['payments']['Row']
type ItemTotal = Database['public']['Views']['item_totals']['Row']



function isOverdue(dueDate: string | null) {
  if (!dueDate) return false
  return new Date(`${dueDate}T00:00:00`) < new Date(new Date().toDateString())
}

function PaymentStatus({ payment: p }: { payment: Payment }) {
  if (p.paid_on)
    return (
      <span className="badge badge-paid">
        <CircleCheck size={13} /> Pagado {formatDate(p.paid_on)}
      </span>
    )
  if (p.due_date && isOverdue(p.due_date))
    return (
      <span className="badge badge-overdue">
        <TriangleAlert size={13} /> Vencido {formatDate(p.due_date)}
      </span>
    )
  return (
    <span className="badge badge-pending">
      <Clock size={13} /> {p.due_date ? `Vence ${formatDate(p.due_date)}` : 'Pendiente'}
    </span>
  )
}

// Renglón de contexto de la tarjeta: cómo se cobra el gasto
function pricingSummary(item: BudgetItem, guests: number | null) {
  if (item.pricing_model === 'per_guest') return `Por invitado × ${guests ?? 0}`
  if (item.pricing_model === 'open') return 'Acumulativo'
  return 'Monto fijo'
}

function responsibleLabel(item: BudgetItem, totals: ItemTotal | undefined) {
  const total = totals?.total ?? 0
  const covered = totals?.covered ?? 0
  if (!item.covered_by || covered <= 0) return 'Pareja'
  if (covered >= total) return item.covered_by
  return `Pareja + ${item.covered_by}`
}

function responsibleBadgeClass(item: BudgetItem, totals: ItemTotal | undefined) {
  const total = totals?.total ?? 0
  const covered = totals?.covered ?? 0
  if (!item.covered_by || covered <= 0) return 'badge-couple'
  if (covered >= total) return 'badge-third-party'
  return 'badge-mixed'
}

type PaymentInput = {
  status: 'paid' | 'pending'
  kind: string
  amount: string
  payer_type: 'couple' | 'third_party'
  due_date: string
  paid_on: string
  paid_by: string
  method: string
}

function paymentToInput(p: Payment): PaymentInput {
  return {
    status: p.paid_on ? 'paid' : 'pending',
    kind: p.kind,
    amount: p.amount.toString(),
    payer_type: p.payer_type === 'third_party' ? 'third_party' : 'couple',
    due_date: p.due_date ?? '',
    paid_on: p.paid_on ?? '',
    paid_by: p.paid_by ?? '',
    method: p.method ?? '',
  }
}

// Lo más común al registrar: "acabo de dar un abono"
function newPaymentInput(): PaymentInput {
  return {
    status: 'paid',
    kind: 'abono',
    amount: '',
    payer_type: 'couple',
    due_date: '',
    paid_on: todayISO(),
    paid_by: '',
    method: '',
  }
}

function paymentInputToRow(v: PaymentInput) {
  const paid = v.status === 'paid'
  return {
    kind: v.kind,
    amount: Number(v.amount),
    payer_type: v.payer_type,
    // Si ya se pagó se conserva la fecha de vencimiento que tenía (historial)
    due_date: v.due_date || null,
    paid_on: paid ? v.paid_on || todayISO() : null,
    paid_by: v.payer_type === 'third_party' ? v.paid_by || null : null,
    method: v.method || null,
  }
}

type PricingModel = 'fixed' | 'per_guest' | 'open'

function toPricingModel(value: string): PricingModel {
  return value === 'per_guest' || value === 'open' ? value : 'fixed'
}

const pricingLabels: Record<PricingModel, string> = {
  fixed: 'Monto fijo',
  per_guest: 'Por invitado',
  open: 'Acumulativo',
}

function suggestedLiquidationDate(item: BudgetItem, eventDate: string | null) {
  return liquidationDate(item.settle_days_before_event, eventDate)
}

type ItemInput = {
  concept: string
  category: string
  vendor: string
  pricing_model: PricingModel
  amount: string
  covered_by: string
  covered_amount: string
  settle_days_before_event: string
}

const emptyItemInput: ItemInput = {
  concept: '',
  category: '',
  vendor: '',
  pricing_model: 'fixed',
  amount: '',
  covered_by: '',
  covered_amount: '',
  settle_days_before_event: '',
}

function itemToInput(item: BudgetItem): ItemInput {
  return {
    concept: item.concept,
    category: item.category ?? '',
    vendor: item.vendor ?? '',
    pricing_model: toPricingModel(item.pricing_model),
    amount: item.amount?.toString() ?? '',
    covered_by: item.covered_by ?? '',
    covered_amount: item.covered_amount?.toString() ?? '',
    settle_days_before_event: item.settle_days_before_event?.toString() ?? '',
  }
}

function ItemFields({
  value,
  onChange,
  wedding,
}: {
  value: ItemInput
  onChange: (v: ItemInput) => void
  wedding: WeddingContext['wedding']
}) {
  const set = (patch: Partial<ItemInput>) => onChange({ ...value, ...patch })
  const guests = wedding.guest_estimate ?? 0
  const settleDate = liquidationDate(Number(value.settle_days_before_event) || null, wedding.event_date)

  return (
    <>
      <div className="form-grid">
        <label className="span-2">
          Concepto
          <input
            value={value.concept}
            onChange={(e) => set({ concept: e.target.value })}
            placeholder="Salón, misa, DJ..."
            required
          />
        </label>
        <label>
          Categoría
          <input value={value.category} onChange={(e) => set({ category: e.target.value })} placeholder="Opcional" />
        </label>
        <label>
          Proveedor
          <input value={value.vendor} onChange={(e) => set({ vendor: e.target.value })} placeholder="Opcional" />
        </label>
        <label>
          Modelo de precio
          <select
            value={value.pricing_model}
            onChange={(e) => {
              const pricing_model = toPricingModel(e.target.value)
              // Un gasto acumulativo no tiene total que liquidar
              set({ pricing_model, ...(pricing_model === 'open' && { settle_days_before_event: '' }) })
            }}
          >
            <option value="fixed">{pricingLabels.fixed}</option>
            <option value="per_guest">{pricingLabels.per_guest}</option>
            <option value="open">{pricingLabels.open} (se va sumando)</option>
          </select>
        </label>
        <label>
          {value.pricing_model === 'per_guest'
            ? 'Precio por invitado'
            : value.pricing_model === 'open'
              ? 'Estimado'
              : 'Monto total'}
          <input
            type="number"
            step="0.01"
            min="0"
            value={value.amount}
            onChange={(e) => set({ amount: e.target.value })}
            placeholder={value.pricing_model === 'open' ? 'Opcional' : undefined}
          />
        </label>
        {value.pricing_model === 'per_guest' && value.amount && (
          <p className="form-note span-2">
            = {formatMoney(Number(value.amount) * guests, wedding.currency)} con {guests} invitados
          </p>
        )}
        {value.pricing_model === 'open' && (
          <p className="form-note span-2">
            El total será lo que vayan registrando en pagos. El estimado sirve para apartarlo en el presupuesto.
          </p>
        )}
        {value.pricing_model !== 'open' && (
          <>
            <label>
              Liquidar días antes de la boda
              <input
                type="number"
                min="0"
                value={value.settle_days_before_event}
                onChange={(e) => set({ settle_days_before_event: e.target.value })}
                placeholder="Opcional"
              />
            </label>
            <p className="form-note form-note-field">{settleDate && `Se liquida el ${formatDate(settleDate)}`}</p>
          </>
        )}
      </div>

      <fieldset>
        <legend>¿Lo cubre alguien más? (opcional)</legend>
        <div className="form-grid">
          <label>
            ¿Quién?
            <input
              value={value.covered_by}
              onChange={(e) => set({ covered_by: e.target.value, covered_amount: e.target.value ? value.covered_amount : '' })}
              placeholder="Padrinos, mamá..."
            />
          </label>
          {value.covered_by && (
            <label>
              ¿Cuánto cubre?
              <input
                type="number"
                step="0.01"
                min="0"
                value={value.covered_amount}
                onChange={(e) => set({ covered_amount: e.target.value })}
              />
            </label>
          )}
        </div>
      </fieldset>
    </>
  )
}

type Balance = Record<'couple' | 'third_party', number>

// Lo que le falta pagar a cada parte. Al editar un pago ya pagado, su monto se devuelve
// al saldo (si no, "lo que falta" saldría de menos). Acumulativo: no hay saldo.
function balanceFor(item: BudgetItem, totals: ItemTotal | undefined, editing: Payment | undefined): Balance | null {
  if (item.pricing_model === 'open' || !totals) return null
  const balance: Balance = {
    couple: (totals.couple_share ?? 0) - (totals.paid_by_couple ?? 0),
    third_party: (totals.covered ?? 0) - (totals.paid_by_third_party ?? 0),
  }
  if (editing?.paid_on) balance[editing.payer_type === 'third_party' ? 'third_party' : 'couple'] += editing.amount
  return balance
}

function PaymentFields({
  value,
  onChange,
  balance,
  currency,
}: {
  value: PaymentInput
  onChange: (v: PaymentInput) => void
  balance: Balance | null
  currency: string
}) {
  const set = (patch: Partial<PaymentInput>) => onChange({ ...value, ...patch })
  const paid = value.status === 'paid'
  const remaining = balance ? Math.max(balance[value.payer_type], 0) : 0

  return (
    <div className="form-grid">
      <div className="segmented span-2" role="group" aria-label="Estado del pago">
        <button
          type="button"
          className={paid ? 'active' : ''}
          aria-pressed={paid}
          onClick={() => set({ status: 'paid', paid_on: value.paid_on || todayISO() })}
        >
          Ya se pagó
        </button>
        <button
          type="button"
          className={paid ? '' : 'active'}
          aria-pressed={!paid}
          onClick={() => set({ status: 'pending' })}
        >
          Está pendiente
        </button>
      </div>

      {/* El atajo va en el renglón de la etiqueta: aparecer/desaparecer no mueve el formulario */}
      <div className="amount-field">
        <div className="field-head">
          <label htmlFor="payment-amount">Monto</label>
          {remaining > 0 && Number(value.amount) !== remaining && (
            <button type="button" className="link fill-remaining" onClick={() => set({ amount: String(remaining) })}>
              Usar lo que falta ({formatMoney(remaining, currency)})
            </button>
          )}
        </div>
        <input
          id="payment-amount"
          type="number"
          step="0.01"
          min="0.01"
          required
          data-autofocus
          value={value.amount}
          onChange={(e) => set({ amount: e.target.value })}
        />
      </div>

      {paid ? (
        <label>
          Fecha de pago
          <input type="date" required value={value.paid_on} onChange={(e) => set({ paid_on: e.target.value })} />
        </label>
      ) : (
        <label>
          Vence el
          <input type="date" value={value.due_date} onChange={(e) => set({ due_date: e.target.value })} />
        </label>
      )}
      <label>
        {paid ? '¿Quién pagó?' : '¿Quién paga?'}
        <select
          value={value.payer_type}
          onChange={(e) => {
            const payer_type = e.target.value as 'couple' | 'third_party'
            set({ payer_type, paid_by: payer_type === 'couple' ? '' : value.paid_by })
          }}
        >
          <option value="couple">La pareja</option>
          <option value="third_party">Un tercero</option>
        </select>
      </label>
      {value.payer_type === 'third_party' && (
        <label>
          ¿Quién?
          <input value={value.paid_by} onChange={(e) => set({ paid_by: e.target.value })} placeholder="Mamá, padrinos..." />
        </label>
      )}
      <label>
        Método
        <input
          value={value.method}
          onChange={(e) => set({ method: e.target.value })}
          placeholder="Opcional: efectivo, transferencia..."
        />
      </label>
    </div>
  )
}

type ExpensesData =
  | { error: string }
  | { items: BudgetItem[]; totals: Record<string, ItemTotal>; payments: Record<string, Payment[]> }

async function fetchExpenses(weddingId: string): Promise<ExpensesData> {
  const [itemsRes, totalsRes, paymentsRes] = await Promise.all([
    supabase.from('budget_items').select('*').eq('wedding_id', weddingId).order('concept'),
    supabase.from('item_totals').select('*').eq('wedding_id', weddingId),
    supabase.from('payments').select('*').eq('wedding_id', weddingId).order('due_date'),
  ])
  const error = itemsRes.error ?? totalsRes.error ?? paymentsRes.error
  if (error) return { error: error.message }

  const payments: Record<string, Payment[]> = {}
  for (const p of paymentsRes.data ?? []) {
    payments[p.item_id] ??= []
    payments[p.item_id].push(p)
  }
  return {
    items: itemsRes.data ?? [],
    totals: Object.fromEntries((totalsRes.data ?? []).map((t) => [t.id as string, t])),
    payments,
  }
}

export default function Expenses() {
  const { wedding } = useOutletContext<WeddingContext>()
  const [items, setItems] = useState<BudgetItem[]>([])
  const [totalsByItem, setTotalsByItem] = useState<Record<string, ItemTotal>>({})
  const [paymentsByItem, setPaymentsByItem] = useState<Record<string, Payment[]>>({})
  const [expanded, setExpanded] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState<ItemInput>(emptyItemInput)
  // Modal de pago: paymentId null = registrar uno nuevo
  const [paymentDialog, setPaymentDialog] = useState<{ item: BudgetItem; paymentId: string | null } | null>(null)
  const [paymentValue, setPaymentValue] = useState<PaymentInput>(newPaymentInput())
  const [savingPayment, setSavingPayment] = useState(false)
  const [deleting, setDeleting] = useState<{ item: BudgetItem; payment: Payment } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // ?gasto=<id> (desde Vencimientos o el tablero): abrir ese gasto y llevar la vista hasta él
  const [searchParams, setSearchParams] = useSearchParams()
  const focusId = searchParams.get('gasto')
  const [highlightId, setHighlightId] = useState<string | null>(null)

  // ?nuevo=1 (desde el tablero vacío): abrir directo el formulario de nuevo gasto
  const [showCreate, setShowCreate] = useState(() => searchParams.get('nuevo') === '1')
  const [newItem, setNewItem] = useState<ItemInput>(emptyItemInput)
  const [anticipoAmount, setAnticipoAmount] = useState('')
  const [anticipoPaidOn, setAnticipoPaidOn] = useState('')
  const [anticipoPaidBy, setAnticipoPaidBy] = useState('')
  const [anticipoPayerType, setAnticipoPayerType] = useState<'couple' | 'third_party'>('couple')
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const grandTotal = items.reduce((sum, i) => sum + (totalsByItem[i.id]?.total ?? 0), 0)

  const applyData = useCallback((data: ExpensesData) => {
    if ('error' in data) return setError(data.error)
    setItems(data.items)
    setTotalsByItem(data.totals)
    setPaymentsByItem(data.payments)
    setLoaded(true)
  }, [])

  // Recarga después de guardar o borrar algo
  async function loadAll() {
    applyData(await fetchExpenses(wedding.id))
  }

  useEffect(() => {
    // Si cambian de boda antes de que llegue la respuesta, se ignora la anterior
    let cancelled = false
    fetchExpenses(wedding.id).then((data) => {
      if (!cancelled) applyData(data)
    })
    return () => {
      cancelled = true
    }
  }, [wedding.id, applyData])

  // Los parámetros ya cumplieron su función: se limpian para que recargar no reabra nada
  useEffect(() => {
    if (searchParams.get('nuevo') === '1') setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  // En cuanto carga la lista, se abre el gasto pedido (ajuste durante el render, sin efecto)
  if (focusId && highlightId !== focusId && items.some((i) => i.id === focusId)) {
    setExpanded(focusId)
    setHighlightId(focusId)
  }

  useEffect(() => {
    if (!focusId || highlightId !== focusId) return
    setSearchParams({}, { replace: true })
    requestAnimationFrame(() =>
      document.getElementById(`gasto-${focusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    )
  }, [focusId, highlightId, setSearchParams])

  function itemInputToRow(value: ItemInput) {
    return {
      concept: value.concept,
      category: value.category || null,
      vendor: value.vendor || null,
      pricing_model: value.pricing_model,
      amount: value.amount ? Number(value.amount) : null,
      covered_by: value.covered_by || null,
      covered_amount: value.covered_amount ? Number(value.covered_amount) : 0,
      settle_days_before_event:
        value.pricing_model !== 'open' && value.settle_days_before_event ? Number(value.settle_days_before_event) : null,
    }
  }

  async function handleCreateItem(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setCreating(true)

    const { data, error } = await supabase
      .from('budget_items')
      .insert({ wedding_id: wedding.id, ...itemInputToRow(newItem) })
      .select()
      .single()

    if (error) {
      setError(error.message)
      setCreating(false)
      return
    }

    if (anticipoAmount) {
      const { error: paymentError } = await supabase.from('payments').insert({
        wedding_id: wedding.id,
        item_id: data.id,
        amount: Number(anticipoAmount),
        kind: 'apartado',
        paid_on: anticipoPaidOn || new Date().toISOString().slice(0, 10),
        paid_by: anticipoPayerType === 'third_party' ? anticipoPaidBy || null : null,
        payer_type: anticipoPayerType,
      })
      if (paymentError) setError(paymentError.message)
    }

    setNewItem(emptyItemInput)
    setAnticipoAmount('')
    setAnticipoPaidOn('')
    setAnticipoPaidBy('')
    setAnticipoPayerType('couple')
    await loadAll()
    setCreating(false)
    setShowCreate(false)
  }

  function openCreate() {
    setError(null)
    setShowCreate(true)
  }

  function startEdit(item: BudgetItem) {
    setError(null)
    setEditingId(item.id)
    setEditValue(itemToInput(item))
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault()
    if (!editingId) return
    setError(null)
    setSaving(true)

    const { error } = await supabase
      .from('budget_items')
      .update(itemInputToRow(editValue))
      .eq('id', editingId)

    if (error) setError(error.message)
    else {
      setEditingId(null)
      await loadAll()
    }
    setSaving(false)
  }

  function toggleExpanded(item: BudgetItem) {
    setExpanded(expanded === item.id ? null : item.id)
    setHighlightId(null)
  }

  function openAddPayment(item: BudgetItem) {
    setError(null)
    setPaymentValue(newPaymentInput())
    setPaymentDialog({ item, paymentId: null })
  }

  function openEditPayment(item: BudgetItem, p: Payment) {
    setError(null)
    setPaymentValue(paymentToInput(p))
    setPaymentDialog({ item, paymentId: p.id })
  }

  async function handleSavePayment(e: FormEvent) {
    e.preventDefault()
    if (!paymentDialog) return
    setError(null)
    setSavingPayment(true)

    const row = paymentInputToRow(paymentValue)
    const { error } = paymentDialog.paymentId
      ? await supabase.from('payments').update(row).eq('id', paymentDialog.paymentId)
      : await supabase
          .from('payments')
          .insert({ ...row, wedding_id: wedding.id, item_id: paymentDialog.item.id })

    setSavingPayment(false)
    if (error) setError(error.message)
    else {
      setPaymentDialog(null)
      await loadAll()
    }
  }

  function askDeletePayment(item: BudgetItem, p: Payment) {
    setError(null)
    setDeleting({ item, payment: p })
  }

  async function handleDeletePayment() {
    if (!deleting) return
    setSavingPayment(true)
    const { error } = await supabase.from('payments').delete().eq('id', deleting.payment.id)
    setSavingPayment(false)
    if (error) setError(error.message)
    else {
      setDeleting(null)
      await loadAll()
    }
  }

  return (
    <div className="expenses-page">
      {items.length > 0 && (
        <div className="page-head">
          <p className="page-summary">
            {items.length} {items.length === 1 ? 'gasto' : 'gastos'} · Total{' '}
            <strong>{formatMoney(grandTotal, wedding.currency)}</strong>
          </p>
          <button type="button" className="btn-icon" onClick={openCreate}>
            <Plus size={18} /> Nuevo gasto
          </button>
        </div>
      )}
      {error && !showCreate && !editingId && !paymentDialog && !deleting && <p className="error">{error}</p>}

      <ul className="expense-list">
        {items.map((item) => {
          const totals = totalsByItem[item.id]
          const payments = paymentsByItem[item.id] ?? []
          const isOpen = expanded === item.id
          const suggestedDue = suggestedLiquidationDate(item, wedding.event_date)
          const total = totals?.total ?? 0
          const paid = totals?.paid ?? 0
          const cumulative = item.pricing_model === 'open'
          const estimate = cumulative ? (item.amount ?? 0) : 0
          const overEstimate = estimate > 0 && total > estimate ? total - estimate : 0
          // Acumulativo: la barra se mide contra el estimado; sin estimado no hay barra
          const target = cumulative ? estimate : total
          const pct = target > 0 ? Math.min((paid / target) * 100, 100) : 0
          const remainingTotal = cumulative ? 0 : Math.max(total - paid, 0)

          return (
            <li
              key={item.id}
              id={`gasto-${item.id}`}
              className={`expense-item ${highlightId === item.id ? 'highlight' : ''}`}
            >
              <button
                type="button"
                className={`expense-card ${isOpen ? 'open' : ''}`}
                aria-expanded={isOpen}
                onClick={() => toggleExpanded(item)}
              >
                <div className="expense-card-top">
                  <div className="expense-card-heading">
                    <span className="expense-card-title">{item.concept}</span>
                    <span className="expense-card-meta">
                      {[pricingSummary(item, wedding.guest_estimate), item.category, item.vendor]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <span className={`badge ${responsibleBadgeClass(item, totals)}`}>
                    {responsibleLabel(item, totals)}
                  </span>
                  <ChevronDown size={18} className="expense-chevron" aria-hidden />
                </div>
                {target > 0 && (
                  <div className="progress">
                    <div
                      className={`progress-fill ${overEstimate > 0 ? 'fill-warning' : ''}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
                <div className="expense-card-amounts">
                  <span>
                    {formatMoney(paid, wedding.currency)} {cumulative ? 'gastado' : 'pagado'}
                  </span>
                  {!cumulative && <span>{formatMoney(total, wedding.currency)} total</span>}
                  {cumulative && overEstimate > 0 && (
                    <span className="over-estimate">
                      Se pasaron del estimado por {formatMoney(overEstimate, wedding.currency)}
                    </span>
                  )}
                  {cumulative && !overEstimate && (
                    <span>{estimate > 0 ? `de ~${formatMoney(estimate, wedding.currency)} estimado` : 'Sin estimado'}</span>
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="expense-detail">
                  {/* Solo datos que no se ven ya en la tarjeta */}
                  {(item.covered_by || suggestedDue || remainingTotal > 0) && (
                    <div className="mini-stats">
                      {remainingTotal > 0 && !cumulative && (
                        <div className="mini-stat">
                          <span>Falta pagar</span>
                          <strong>{formatMoney(remainingTotal, wedding.currency)}</strong>
                        </div>
                      )}
                      {item.covered_by && (
                        <>
                          <div className="mini-stat">
                            <span>Cubre {item.covered_by}</span>
                            <strong>{formatMoney(totals?.covered, wedding.currency)}</strong>
                          </div>
                          <div className="mini-stat">
                            <span>Le toca a la pareja</span>
                            <strong>{formatMoney(totals?.couple_share, wedding.currency)}</strong>
                          </div>
                        </>
                      )}
                      {suggestedDue && (
                        <div className="mini-stat">
                          <span>Liquidar antes del</span>
                          <strong>{formatDate(suggestedDue)}</strong>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="payments-head">
                    <h4>Pagos</h4>
                    <div className="detail-actions">
                      <button type="button" className="secondary btn-icon" onClick={() => startEdit(item)}>
                        <Pencil size={16} /> Editar gasto
                      </button>
                      <button type="button" className="btn-icon" onClick={() => openAddPayment(item)}>
                        <Plus size={18} /> Registrar pago
                      </button>
                    </div>
                  </div>

                  <div className="payments-list">
                    {/* Cada fila usa las columnas de la lista (subgrid): monto, quién, estado y método quedan alineados */}
                    {payments.map((p) => (
                      <div key={p.id} className="payment-row">
                        <span className="payment-amount">{formatMoney(p.amount, wedding.currency)}</span>
                        <span
                          className={`badge payment-payer ${p.payer_type === 'third_party' ? 'badge-third-party' : 'badge-couple'}`}
                        >
                          {p.payer_type === 'third_party' ? p.paid_by || 'Tercero' : 'Pareja'}
                        </span>
                        <PaymentStatus payment={p} />
                        <span className="payment-method">{p.method}</span>
                        <span className="payment-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => openEditPayment(item, p)}
                            aria-label="Editar pago"
                            title="Editar pago"
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => askDeletePayment(item, p)}
                            aria-label="Borrar pago"
                            title="Borrar pago"
                          >
                            <Trash2 size={16} />
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                  {payments.length === 0 && <p className="empty-hint">Sin pagos registrados.</p>}
                </div>
              )}

            </li>
          )
        })}
      </ul>

      {loaded && items.length === 0 && (
        <section className="card empty-state">
          <div className="icon-bubble icon-couple">
            <Receipt size={22} />
          </div>
          <h3>Aún no hay gastos</h3>
          <p className="card-caption">Empieza por lo que ya tienes apartado: salón, misa, música...</p>
          <button type="button" className="btn-icon" onClick={openCreate}>
            <Plus size={18} /> Agregar el primer gasto
          </button>
        </section>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="¿Borrar este pago?"
        subtitle={deleting?.item.concept}
        confirmLabel="Borrar pago"
        danger
        busy={savingPayment}
        error={error}
        onConfirm={handleDeletePayment}
        onClose={() => setDeleting(null)}
      >
        {deleting && (
          <>
            <dl className="confirm-summary">
              <dt>Monto</dt>
              <dd>{formatMoney(deleting.payment.amount, wedding.currency)}</dd>
              <dt>{deleting.payment.paid_on ? 'Pagó' : 'Paga'}</dt>
              <dd>{deleting.payment.payer_type === 'third_party' ? deleting.payment.paid_by || 'Un tercero' : 'La pareja'}</dd>
              <dt>{deleting.payment.paid_on ? 'Pagado el' : 'Vence el'}</dt>
              <dd>
                {deleting.payment.paid_on
                  ? formatDate(deleting.payment.paid_on)
                  : deleting.payment.due_date
                    ? formatDate(deleting.payment.due_date)
                    : 'Sin fecha'}
              </dd>
            </dl>
            <p className="confirm-warning">Esta acción no se puede deshacer.</p>
          </>
        )}
      </ConfirmDialog>

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Nuevo gasto">
        <form onSubmit={handleCreateItem} className="modal-form">
          <div className="modal-body">
            {error && <p className="error">{error}</p>}
            <ItemFields value={newItem} onChange={setNewItem} wedding={wedding} />

            <fieldset>
              <legend>¿Ya diste un anticipo? (opcional)</legend>
              <div className="form-grid">
                <label>
                  Monto pagado
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={anticipoAmount}
                    onChange={(e) => setAnticipoAmount(e.target.value)}
                  />
                </label>
                <label>
                  Fecha en que se pagó
                  <input type="date" value={anticipoPaidOn} onChange={(e) => setAnticipoPaidOn(e.target.value)} />
                </label>
                <label>
                  ¿Quién pagó?
                  <select
                    value={anticipoPayerType}
                    onChange={(e) => setAnticipoPayerType(e.target.value as 'couple' | 'third_party')}
                  >
                    <option value="couple">La pareja</option>
                    <option value="third_party">Un tercero</option>
                  </select>
                </label>
                {anticipoPayerType === 'third_party' && (
                  <label>
                    ¿Quién?
                    <input
                      value={anticipoPaidBy}
                      onChange={(e) => setAnticipoPaidBy(e.target.value)}
                      placeholder="Mamá, padrinos..."
                    />
                  </label>
                )}
              </div>
            </fieldset>
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setShowCreate(false)}>
              Cancelar
            </button>
            <button type="submit" disabled={creating}>
              {creating ? 'Guardando...' : 'Agregar gasto'}
            </button>
          </footer>
        </form>
      </Modal>

      <Modal
        open={paymentDialog !== null}
        onClose={() => setPaymentDialog(null)}
        title={paymentDialog?.paymentId ? 'Editar pago' : 'Registrar pago'}
        subtitle={paymentDialog?.item.concept}
      >
        {paymentDialog && (
          <form onSubmit={handleSavePayment} className="modal-form">
            <div className="modal-body">
              {error && <p className="error">{error}</p>}
              <PaymentFields
                value={paymentValue}
                onChange={setPaymentValue}
                balance={balanceFor(
                  paymentDialog.item,
                  totalsByItem[paymentDialog.item.id],
                  paymentsByItem[paymentDialog.item.id]?.find((p) => p.id === paymentDialog.paymentId),
                )}
                currency={wedding.currency}
              />
            </div>
            <footer className="modal-foot">
              <button type="button" className="secondary" onClick={() => setPaymentDialog(null)}>
                Cancelar
              </button>
              <button type="submit" disabled={savingPayment}>
                {savingPayment ? 'Guardando...' : paymentDialog.paymentId ? 'Guardar cambios' : 'Registrar pago'}
              </button>
            </footer>
          </form>
        )}
      </Modal>

      <Modal open={editingId !== null} onClose={() => setEditingId(null)} title="Editar gasto">
        <form onSubmit={handleSaveEdit} className="modal-form">
          <div className="modal-body">
            {error && <p className="error">{error}</p>}
            <ItemFields value={editValue} onChange={setEditValue} wedding={wedding} />
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setEditingId(null)}>
              Cancelar
            </button>
            <button type="submit" disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </footer>
        </form>
      </Modal>
    </div>
  )
}
