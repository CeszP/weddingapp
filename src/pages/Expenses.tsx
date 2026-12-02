import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Plus, Receipt } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDate, liquidationDate } from '../lib/dates'
import Modal from '../components/Modal'
import type { Database } from '../lib/database.types'
import type { WeddingContext } from './WeddingLayout'

type BudgetItem = Database['public']['Tables']['budget_items']['Row']
type Payment = Database['public']['Tables']['payments']['Row']
type ItemTotal = Database['public']['Views']['item_totals']['Row']

function formatMoney(amount: number | null, currency: string) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(amount ?? 0)
}


function isOverdue(dueDate: string | null) {
  if (!dueDate) return false
  return new Date(`${dueDate}T00:00:00`) < new Date(new Date().toDateString())
}

const kindLabels: Record<string, string> = {
  apartado: 'Apartado',
  abono: 'Abono',
  liquidacion: 'Liquidación',
}

function kindLabel(kind: string) {
  return kindLabels[kind] ?? kind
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
    kind: p.kind,
    amount: p.amount.toString(),
    payer_type: p.payer_type === 'third_party' ? 'third_party' : 'couple',
    due_date: p.due_date ?? '',
    paid_on: p.paid_on ?? '',
    paid_by: p.paid_by ?? '',
    method: p.method ?? '',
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

function defaultAddPayment(totals: ItemTotal | undefined, hasLiquidacion: boolean, suggestedDue: string): PaymentInput {
  const remaining = Math.max((totals?.total ?? 0) - (totals?.paid ?? 0), 0)
  const kind = suggestedDue && !hasLiquidacion ? 'liquidacion' : 'abono'
  return {
    kind,
    amount: kind === 'liquidacion' ? String(remaining) : '',
    payer_type: 'couple',
    due_date: kind === 'liquidacion' ? suggestedDue : '',
    paid_on: '',
    paid_by: '',
    method: '',
  }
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

function PaymentFields({
  value,
  onChange,
  suggestedDue,
  totals,
  cumulative,
}: {
  value: PaymentInput
  onChange: (v: PaymentInput) => void
  suggestedDue: string
  totals: ItemTotal | undefined
  cumulative: boolean // gasto acumulativo: no hay tipos ni liquidación, cada pago es una compra más
}) {
  return (
    <>
      {!cumulative && (
        <label>
          Tipo
          <select
            value={value.kind}
            onChange={(e) => {
              const kind = e.target.value
              const remaining = Math.max((totals?.total ?? 0) - (totals?.paid ?? 0), 0)
              onChange({
                ...value,
                kind,
                amount: kind === 'liquidacion' ? String(remaining) : value.amount,
                due_date: kind === 'liquidacion' ? suggestedDue : value.due_date,
              })
            }}
          >
            <option value="apartado">Apartado</option>
            <option value="abono">Abono</option>
            <option value="liquidacion">Liquidación</option>
          </select>
        </label>
      )}
      <label>
        Monto
        <input
          type="number"
          step="0.01"
          min="0"
          required
          readOnly={value.kind === 'liquidacion'}
          value={value.amount}
          onChange={(e) => onChange({ ...value, amount: e.target.value })}
        />
      </label>
      <label>
        ¿Quién paga?
        <select
          value={value.payer_type}
          onChange={(e) => {
            const payer_type = e.target.value as 'couple' | 'third_party'
            onChange({ ...value, payer_type, paid_by: payer_type === 'couple' ? '' : value.paid_by })
          }}
        >
          <option value="couple">La pareja</option>
          <option value="third_party">Un tercero</option>
        </select>
      </label>
      {value.payer_type === 'third_party' && (
        <label>
          ¿Quién?
          <input
            value={value.paid_by}
            onChange={(e) => onChange({ ...value, paid_by: e.target.value })}
            placeholder="Mamá, padrinos..."
          />
        </label>
      )}
      {value.kind !== 'liquidacion' && (
        <label>
          Vence (si aún no se paga)
          <input type="date" value={value.due_date} onChange={(e) => onChange({ ...value, due_date: e.target.value })} />
        </label>
      )}
      <label>
        Pagado el (si ya se pagó)
        <input type="date" value={value.paid_on} onChange={(e) => onChange({ ...value, paid_on: e.target.value })} />
      </label>
      <label>
        Método
        <input value={value.method} onChange={(e) => onChange({ ...value, method: e.target.value })} />
      </label>
    </>
  )
}

export default function Expenses() {
  const { wedding } = useOutletContext<WeddingContext>()
  const [items, setItems] = useState<BudgetItem[]>([])
  const [totalsByItem, setTotalsByItem] = useState<Record<string, ItemTotal>>({})
  const [paymentsByItem, setPaymentsByItem] = useState<Record<string, Payment[]>>({})
  const [expanded, setExpanded] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState<ItemInput>(emptyItemInput)
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null)
  const [editPaymentValue, setEditPaymentValue] = useState<PaymentInput | null>(null)
  const [addPayment, setAddPayment] = useState<PaymentInput>(defaultAddPayment(undefined, false, ''))
  const [error, setError] = useState<string | null>(null)

  const [showCreate, setShowCreate] = useState(false)
  const [newItem, setNewItem] = useState<ItemInput>(emptyItemInput)
  const [anticipoAmount, setAnticipoAmount] = useState('')
  const [anticipoPaidOn, setAnticipoPaidOn] = useState('')
  const [anticipoPaidBy, setAnticipoPaidBy] = useState('')
  const [anticipoPayerType, setAnticipoPayerType] = useState<'couple' | 'third_party'>('couple')
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)

  async function loadAll() {
    const [{ data: itemsData, error: itemsError }, { data: totalsData, error: totalsError }] =
      await Promise.all([
        supabase
          .from('budget_items')
          .select('*')
          .eq('wedding_id', wedding.id)
          .order('concept'),
        supabase.from('item_totals').select('*').eq('wedding_id', wedding.id),
      ])

    if (itemsError) return setError(itemsError.message)
    if (totalsError) return setError(totalsError.message)

    setItems(itemsData ?? [])
    setTotalsByItem(Object.fromEntries((totalsData ?? []).map((t) => [t.id as string, t])))

    const { data: paymentsData, error: paymentsError } = await supabase
      .from('payments')
      .select('*')
      .eq('wedding_id', wedding.id)
      .order('due_date')

    if (paymentsError) return setError(paymentsError.message)

    const grouped: Record<string, Payment[]> = {}
    for (const p of paymentsData ?? []) {
      grouped[p.item_id] ??= []
      grouped[p.item_id].push(p)
    }
    setPaymentsByItem(grouped)
  }

  useEffect(() => {
    loadAll()
  }, [wedding.id])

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
    if (expanded === item.id) {
      setExpanded(null)
      return
    }
    setExpanded(item.id)
    const payments = paymentsByItem[item.id] ?? []
    const hasLiquidacion = payments.some((p) => p.kind === 'liquidacion')
    const suggestedDue = suggestedLiquidationDate(item, wedding.event_date)
    setAddPayment(defaultAddPayment(totalsByItem[item.id], hasLiquidacion, suggestedDue))
  }

  async function handleAddPayment(itemId: string) {
    setError(null)

    const { error } = await supabase.from('payments').insert({
      wedding_id: wedding.id,
      item_id: itemId,
      amount: Number(addPayment.amount),
      kind: addPayment.kind,
      due_date: addPayment.due_date || null,
      paid_on: addPayment.paid_on || null,
      paid_by: addPayment.payer_type === 'third_party' ? addPayment.paid_by || null : null,
      payer_type: addPayment.payer_type,
      method: addPayment.method || null,
    })

    if (error) {
      setError(error.message)
      return
    }
    await loadAll()
    setAddPayment(defaultAddPayment(undefined, false, ''))
  }

  function startEditPayment(p: Payment) {
    setEditingPaymentId(p.id)
    setEditPaymentValue(paymentToInput(p))
  }

  async function handleSavePayment() {
    if (!editingPaymentId || !editPaymentValue) return
    setError(null)

    const { error } = await supabase
      .from('payments')
      .update({
        kind: editPaymentValue.kind,
        amount: Number(editPaymentValue.amount),
        payer_type: editPaymentValue.payer_type,
        due_date: editPaymentValue.due_date || null,
        paid_on: editPaymentValue.paid_on || null,
        paid_by: editPaymentValue.payer_type === 'third_party' ? editPaymentValue.paid_by || null : null,
        method: editPaymentValue.method || null,
      })
      .eq('id', editingPaymentId)

    if (error) setError(error.message)
    else {
      setEditingPaymentId(null)
      setEditPaymentValue(null)
      await loadAll()
    }
  }

  async function handleDeletePayment(id: string) {
    if (!confirm('¿Borrar este pago? No se puede deshacer.')) return
    setError(null)

    const { error } = await supabase.from('payments').delete().eq('id', id)
    if (error) setError(error.message)
    else await loadAll()
  }

  return (
    <div className="expenses-page">
      <div className="page-head">
        <h2>Gastos</h2>
        {items.length > 0 && (
          <button type="button" className="btn-icon" onClick={openCreate}>
            <Plus size={18} /> Nuevo gasto
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}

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

          return (
            <li key={item.id} className="expense-item">
              <button type="button" className="expense-card" onClick={() => toggleExpanded(item)}>
                <div className="expense-card-top">
                  <div className="expense-card-heading">
                    <span className="expense-card-title">{item.concept}</span>
                    {item.vendor && <span className="expense-card-vendor">{item.vendor}</span>}
                  </div>
                  <span className={`badge ${responsibleBadgeClass(item, totals)}`}>
                    {responsibleLabel(item, totals)}
                  </span>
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
                  <div className="mini-stats">
                    <div className="mini-stat">
                      <span>Modelo</span>
                      <strong>
                        {item.pricing_model === 'per_guest'
                          ? `Por invitado × ${wedding.guest_estimate ?? 0}`
                          : pricingLabels[toPricingModel(item.pricing_model)]}
                      </strong>
                    </div>
                    {estimate > 0 && (
                      <div className="mini-stat">
                        <span>Estimado</span>
                        <strong>{formatMoney(estimate, wedding.currency)}</strong>
                      </div>
                    )}
                    {item.covered_by && (
                      <div className="mini-stat">
                        <span>Cubre {item.covered_by}</span>
                        <strong>{formatMoney(item.covered_amount, wedding.currency)}</strong>
                      </div>
                    )}
                    <div className="mini-stat">
                      <span>Le toca a la pareja</span>
                      <strong>{formatMoney(totals?.couple_share, wedding.currency)}</strong>
                    </div>
                    {suggestedDue && (
                      <div className="mini-stat">
                        <span>Liquidar antes del</span>
                        <strong>{formatDate(suggestedDue)}</strong>
                      </div>
                    )}
                  </div>

                  <button type="button" className="secondary" onClick={() => startEdit(item)}>
                    Editar gasto inicial
                  </button>

                  <div className="payments-list">
                    {payments.map((p) =>
                      editingPaymentId === p.id && editPaymentValue ? (
                        <div key={p.id} className="payment-row payment-row-editing">
                          <PaymentFields
                            value={editPaymentValue}
                            onChange={setEditPaymentValue}
                            suggestedDue={suggestedDue}
                            totals={totals}
                            cumulative={cumulative}
                          />
                          <div className="edit-actions">
                            <button type="button" onClick={handleSavePayment}>
                              Guardar
                            </button>
                            <button
                              type="button"
                              className="link"
                              onClick={() => {
                                setEditingPaymentId(null)
                                setEditPaymentValue(null)
                              }}
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div key={p.id} className="payment-row">
                          <div className="payment-row-main">
                            {!cumulative && <span className="badge badge-kind">{kindLabel(p.kind)}</span>}
                            <span className="payment-amount">{formatMoney(p.amount, wedding.currency)}</span>
                            <span className={`badge ${p.payer_type === 'third_party' ? 'badge-third-party' : 'badge-couple'}`}>
                              {p.payer_type === 'third_party' ? p.paid_by || 'Tercero' : 'Pareja'}
                            </span>
                          </div>
                          <div className="payment-row-meta">
                            {p.paid_on ? (
                              <span className="badge badge-paid">✓ Pagado {formatDate(p.paid_on)}</span>
                            ) : p.due_date ? (
                              <span className={`badge ${isOverdue(p.due_date) ? 'badge-overdue' : 'badge-pending'}`}>
                                {isOverdue(p.due_date) ? '⚠ Vencido' : '⏳ Vence'} {formatDate(p.due_date)}
                              </span>
                            ) : (
                              <span className="badge badge-pending">⏳ Pendiente</span>
                            )}
                            {p.method && <span>{p.method}</span>}
                          </div>
                          <div className="payment-row-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => startEditPayment(p)}
                              aria-label="Editar pago"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => handleDeletePayment(p.id)}
                              aria-label="Borrar pago"
                            >
                              Borrar
                            </button>
                          </div>
                        </div>
                      ),
                    )}
                    {payments.length === 0 && <p className="empty-hint">Sin pagos registrados.</p>}
                  </div>

                  <form
                    className="payment-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      handleAddPayment(item.id)
                    }}
                  >
                    <PaymentFields
                      value={addPayment}
                      onChange={setAddPayment}
                      suggestedDue={suggestedDue}
                      totals={totals}
                      cumulative={cumulative}
                    />
                    <button type="submit">Agregar pago</button>
                  </form>
                </div>
              )}

            </li>
          )
        })}
      </ul>

      {items.length === 0 && (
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
