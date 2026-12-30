import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import {
  Briefcase,
  ChevronDown,
  CircleCheck,
  Clock,
  Eye,
  Lock,
  MessageSquarePlus,
  Package,
  Paperclip,
  Pencil,
  Plane,
  Plus,
  Receipt,
  Trash2,
  TriangleAlert,
  Wallet,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDate, liquidationDate, todayISO } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { deleteDocuments, deleteItemDocuments, openDocument, uploadDocument } from '../lib/documents'
import type { Attachment } from '../lib/documents'
import Modal from './Modal'
import CategoryField from './CategoryField'
import ConfirmDialog from './ConfirmDialog'
import ApplyPackageDialog from './ApplyPackage'
import { DeleteRequestDialog, RequestCard, RequestDialog } from './Requests'
import { changesOf } from '../lib/requests'
import CatalogConcept, { buildCatalog } from './CatalogConcept'
import AccountPaymentDialog from './AccountPayment'
import CreditsNote from './Credits'
import type { Account } from './AccountPayment'
import type { CatalogEntry } from './CatalogConcept'
import { belowMinimum, conceptKey, fetchPackages } from '../lib/packages'
import type { ChangeRequest } from '../lib/requests'
import { ItemDocuments, ReceiptField } from './Documents'
import type { Database } from '../lib/database.types'
import type { WeddingContext } from '../pages/WeddingLayout'

type BudgetItem = Database['public']['Tables']['budget_items']['Row']
type Payment = Database['public']['Tables']['payments']['Row']
export type ItemTotal = Database['public']['Views']['item_totals']['Row']
type Wedding = WeddingContext['wedding']
type Access = WeddingContext['access']
type CoupleItem = {
  id: string
  concept: string
  category: string | null
  vendor: string | null
  service_date: string | null
}

// Cada gasto es de quien lo registró: la pareja o el planner. Solo su dueño lo cambia.
function canEdit(item: BudgetItem, access: Access) {
  return item.owner === access.role
}

// Los gastos de la boda y los de la luna de miel se manejan igual; cambian textos y algunos campos
export type Scope = 'wedding' | 'honeymoon'

const scopeText = {
  wedding: {
    count: ['gasto', 'gastos'],
    newButton: 'Nuevo gasto',
    createTitle: 'Nuevo gasto',
    createSubmit: 'Agregar gasto',
    editTitle: 'Editar gasto',
    editButton: 'Editar gasto',
    emptyTitle: 'Aún no hay gastos',
    emptyCaption: 'Empieza por lo que ya tienes apartado: salón, misa, música...',
    emptyButton: 'Agregar el primer gasto',
    conceptPlaceholder: 'Salón, misa, DJ...',
    settleLabel: 'Liquidar días antes de la boda',
  },
  honeymoon: {
    count: ['reserva o gasto', 'reservas y gastos'],
    newButton: 'Nueva reserva',
    createTitle: 'Nueva reserva o gasto',
    createSubmit: 'Agregar',
    editTitle: 'Editar reserva',
    editButton: 'Editar',
    emptyTitle: 'Aún no hay reservas',
    emptyCaption: 'Agrega lo que ya reservaron o cotizaron: vuelos, hotel, tours...',
    emptyButton: 'Agregar la primera reserva',
    conceptPlaceholder: 'Vuelo, hotel, tour...',
    settleLabel: 'Liquidar días antes del viaje',
  },
}

// El planner registra lo que le cobra a la pareja: sus servicios
const plannerText: typeof scopeText.wedding = {
  count: ['servicio', 'servicios'],
  newButton: 'Nuevo servicio',
  createTitle: 'Nuevo servicio',
  createSubmit: 'Agregar servicio',
  editTitle: 'Editar servicio',
  editButton: 'Editar servicio',
  emptyTitle: 'Aún no hay servicios',
  emptyCaption: 'Registra lo que le cobras a la pareja: paquete, coordinación, banquete, decoración...',
  emptyButton: 'Agregar el primer servicio',
  conceptPlaceholder: 'Coordinación, banquete, decoración...',
  settleLabel: 'Liquidar días antes de la boda',
}

const travelCategories = [
  'Vuelos',
  'Hospedaje',
  'Traslados',
  'Tours y actividades',
  'Comidas',
  'Seguro de viaje',
  'Otros',
]

// Fecha desde la que se cuenta "liquidar N días antes": la boda o la salida del viaje
function baseDate(scope: Scope, wedding: Wedding) {
  return scope === 'honeymoon' ? wedding.honeymoon_start : wedding.event_date
}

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
  if (item.pricing_model === 'per_guest') {
    return `Por invitado × ${guests ?? 0}`
  }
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

type ItemInput = {
  concept: string
  category: string
  vendor: string
  pricing_model: PricingModel
  amount: string
  covered_by: string
  covered_amount: string
  settle_days_before_event: string
  booking_ref: string
  service_date: string
  /** Gasto de la pareja: el planner puede ver sus montos */
  share_amounts: boolean
  /** Gasto del planner: lo que a él le cuesta (solo él lo ve) */
  internal_cost: string
  /** El planner lo anota pero lo paga la pareja directo: pasa a ser gasto de ella, compartido con él */
  couple_pays: boolean
  /** Por invitado: se cobra al menos con este número (p. ej. el mínimo del salón) */
  min_guests: string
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
  booking_ref: '',
  service_date: '',
  share_amounts: false,
  internal_cost: '',
  couple_pays: false,
  min_guests: '',
}

function itemToInput(item: BudgetItem, internalCost: number | null | undefined): ItemInput {
  return {
    concept: item.concept,
    category: item.category ?? '',
    vendor: item.vendor ?? '',
    pricing_model: toPricingModel(item.pricing_model),
    amount: item.amount?.toString() ?? '',
    covered_by: item.covered_by ?? '',
    covered_amount: item.covered_amount?.toString() ?? '',
    settle_days_before_event: item.settle_days_before_event?.toString() ?? '',
    booking_ref: item.booking_ref ?? '',
    service_date: item.service_date ?? '',
    share_amounts: item.share_amounts,
    internal_cost: internalCost?.toString() ?? '',
    couple_pays: false,
    min_guests: item.min_guests?.toString() ?? '',
  }
}

function ItemFields({
  value,
  onChange,
  wedding,
  scope,
  access,
  catalog,
  categories = [],
  editing = false,
}: {
  value: ItemInput
  onChange: (v: ItemInput) => void
  wedding: Wedding
  scope: Scope
  access: Access
  /** Servicios de los paquetes del planner para sugerir al escribir el concepto */
  catalog?: CatalogEntry[]
  /** Categorías que ya se usan en esta lista, para elegir de ellas */
  categories?: string[]
  /** Editando un gasto que ya existe (pasarlo a la pareja ya no se puede deshacer) */
  editing?: boolean
}) {
  const set = (patch: Partial<ItemInput>) => onChange({ ...value, ...patch })
  // De qué paquete(s) salieron los datos sugeridos; se olvida en cuanto cambia el concepto
  const [pickedFrom, setPickedFrom] = useState<string | null>(null)
  const guests = wedding.guest_estimate ?? 0
  const base = baseDate(scope, wedding)
  const settleDate = liquidationDate(Number(value.settle_days_before_event) || null, base)
  const trip = scope === 'honeymoon'
  const planner = access.role === 'planner'
  // La pareja decide qué gastos suyos ve el planner (los del viaje nunca)
  const canShare = !planner && !trip && wedding.planner_id !== null

  return (
    <>
      <div className="form-grid">
        <label className="span-2">
          Concepto
          {catalog ? (
            <CatalogConcept
              value={value.concept}
              onChange={(concept) => {
                set({ concept })
                setPickedFrom(null)
              }}
              onPick={(e) => {
                set({
                  concept: e.concept,
                  category: e.category ?? value.category,
                  pricing_model: e.pricing_model,
                  amount: String(e.amount),
                  internal_cost: e.internal_cost == null ? '' : String(e.internal_cost),
                  couple_pays: e.couple_pays,
                  settle_days_before_event:
                    e.settle_days_before_event == null
                      ? value.settle_days_before_event
                      : String(e.settle_days_before_event),
                })
                setPickedFrom(e.packages.join(', '))
              }}
              catalog={catalog}
              placeholder={
                catalog.length > 0
                  ? 'Escribe o elige de tus paquetes'
                  : (planner ? plannerText : scopeText[scope]).conceptPlaceholder
              }
              money={(n) => formatMoney(n, wedding.currency)}
            />
          ) : (
            <input
              value={value.concept}
              onChange={(e) => set({ concept: e.target.value })}
              placeholder={(planner ? plannerText : scopeText[scope]).conceptPlaceholder}
              required
            />
          )}
          {pickedFrom && (
            <span className="field-hint">
              <Package size={12} aria-hidden /> Con los datos de {pickedFrom}. Ajusta lo que cambie para esta boda.
            </span>
          )}
        </label>
        <CategoryField
          value={value.category}
          onChange={(category) => set({ category })}
          existing={categories}
          suggestions={trip ? travelCategories : []}
        />
        <label>
          Proveedor
          <input
            value={value.vendor}
            onChange={(e) => set({ vendor: e.target.value })}
            placeholder={trip ? 'Aerolínea, hotel...' : 'Opcional'}
          />
        </label>
        {trip && (
          <>
            <label>
              Folio o confirmación
              <input
                value={value.booking_ref}
                onChange={(e) => set({ booking_ref: e.target.value })}
                placeholder="Si ya está reservado"
                autoComplete="off"
              />
            </label>
            <label>
              Fecha del servicio
              <input type="date" value={value.service_date} onChange={(e) => set({ service_date: e.target.value })} />
            </label>
          </>
        )}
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
            {/* Precio por invitado solo tiene sentido en la boda */}
            {!trip && <option value="per_guest">{pricingLabels.per_guest}</option>}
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
        {planner && !value.couple_pays && (
          <label className="span-2">
            Tu costo interno{value.pricing_model === 'per_guest' ? ' por invitado' : ''}
            <input
              type="number"
              step="0.01"
              min="0"
              value={value.internal_cost}
              onChange={(e) => set({ internal_cost: e.target.value })}
              placeholder="Opcional · solo tú lo ves, la pareja no"
            />
          </label>
        )}
        {value.pricing_model === 'per_guest' && (
          <label className="span-2">
            Mínimo de invitados (opcional)
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={value.min_guests}
              onChange={(e) => set({ min_guests: e.target.value })}
              placeholder="Si el proveedor pide un mínimo de invitados"
            />
          </label>
        )}
        {value.pricing_model === 'per_guest' && value.amount && (
          <p className="form-note span-2">
            = {formatMoney(Number(value.amount) * guests, wedding.currency)} con {guests} invitados
            {belowMinimum(guests, Number(value.min_guests) || null) && ` · no alcanza el mínimo de ${value.min_guests}`}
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
              {scopeText[scope].settleLabel}
              <input
                type="number"
                min="0"
                value={value.settle_days_before_event}
                onChange={(e) => set({ settle_days_before_event: e.target.value })}
                placeholder="Opcional"
              />
            </label>
            <p className="form-note form-note-field">
              {settleDate
                ? `Se liquida el ${formatDate(settleDate)}`
                : value.settle_days_before_event && !base
                  ? trip
                    ? 'Agrega la fecha del viaje para calcularla'
                    : 'Agrega la fecha de la boda para calcularla'
                  : ''}
            </p>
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
              onChange={(e) =>
                set({ covered_by: e.target.value, covered_amount: e.target.value ? value.covered_amount : '' })
              }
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

      {planner && !trip && (
        <div className="check-row">
          <input
            id="couple-pays"
            type="checkbox"
            checked={value.couple_pays}
            onChange={(e) => set({ couple_pays: e.target.checked })}
            aria-describedby="couple-pays-hint"
          />
          <div>
            <label htmlFor="couple-pays">Lo paga la pareja directo al proveedor</label>
            <small id="couple-pays-hint" className={editing && value.couple_pays ? 'warning-text' : undefined}>
              {editing && value.couple_pays
                ? 'Al guardar pasa a ser gasto de la pareja y ya no podrás editarlo. Seguirás viendo sus montos y pagos.'
                : 'Para coordinarlo (misa, souvenirs...). La pareja lo edita y registra sus pagos; tú ves montos y pagos.'}
            </small>
          </div>
        </div>
      )}

      {canShare && (
        <div className="check-row">
          <input
            id="share-amounts"
            type="checkbox"
            checked={value.share_amounts}
            onChange={(e) => set({ share_amounts: e.target.checked })}
            aria-describedby="share-amounts-hint"
          />
          <div>
            <label htmlFor="share-amounts">Compartir montos y pagos con su planner</label>
            <small id="share-amounts-hint">Si no, solo ve el concepto, el proveedor y la categoría.</small>
          </div>
        </div>
      )}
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
          <input
            value={value.paid_by}
            onChange={(e) => set({ paid_by: e.target.value })}
            placeholder="Mamá, padrinos..."
          />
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
  | {
      items: BudgetItem[]
      totals: Record<string, ItemTotal>
      payments: Record<string, Payment[]>
      docs: Record<string, Attachment[]>
      costs: Record<string, number | null>
      coupleItems: CoupleItem[]
    }

// Un servicio que la pareja pidió y el planner no ha aprobado: se ve en la lista, pero no suma a ningún total
function PendingServiceItem(props: {
  request: ChangeRequest
  open: boolean
  onToggle: () => void
  wedding: Wedding
  access: Access
  onChanged: () => void
}) {
  const { request: r, open, onToggle, wedding, access, onChanged } = props
  const c = changesOf(r)
  const amount = c.amount == null || c.amount === '' ? null : Number(c.amount)
  const perGuest = c.pricing_model === 'per_guest'
  const total = amount == null ? null : perGuest ? amount * (wedding.guest_estimate ?? 0) : amount
  const meta = [
    perGuest ? `Por invitado × ${wedding.guest_estimate ?? 0}` : null,
    typeof c.category === 'string' ? c.category : null,
    typeof c.vendor === 'string' ? c.vendor : null,
  ].filter(Boolean)

  return (
    <li className="expense-item expense-item-pending">
      <button type="button" className={`expense-card ${open ? 'open' : ''}`} aria-expanded={open} onClick={onToggle}>
        <div className="expense-card-top">
          <div className="expense-card-heading">
            <span className="expense-card-title">{String(c.concept ?? 'Servicio nuevo')}</span>
            <span className="expense-card-meta">{meta.join(' · ') || 'Servicio pedido por la pareja'}</span>
          </div>
          <span className="badge badge-pending">
            <Clock size={12} aria-hidden /> Por aprobar
          </span>
          <ChevronDown size={18} className="expense-chevron" aria-hidden />
        </div>
        <div className="expense-card-amounts">
          <span>{total == null ? 'Sin precio propuesto' : `~${formatMoney(total, wedding.currency)} propuesto`}</span>
          <span>No suma al total hasta que se apruebe</span>
        </div>
      </button>
      {open && (
        <div className="expense-detail">
          <RequestCard
            request={r}
            access={access}
            currency={wedding.currency}
            showTitle={false}
            onChanged={onChanged}
          />
        </div>
      )}
    </li>
  )
}

function groupBy<T>(rows: T[], key: (r: T) => string) {
  const out: Record<string, T[]> = {}
  for (const r of rows) (out[key(r)] ??= []).push(r)
  return out
}

async function fetchExpenses(weddingId: string, scope: Scope, access: Access): Promise<ExpensesData> {
  const planner = access.role === 'planner'
  const [itemsRes, totalsRes, paymentsRes, docsRes, costsRes, coupleRes] = await Promise.all([
    supabase.from('budget_items').select('*').eq('wedding_id', weddingId).eq('scope', scope).order('concept'),
    supabase.from('item_totals').select('*').eq('wedding_id', weddingId).eq('scope', scope),
    supabase.from('payments').select('*').eq('wedding_id', weddingId).order('due_date'),
    supabase.from('attachments').select('*').eq('wedding_id', weddingId).order('created_at'),
    // Solo para el planner: su costo interno y lo que contrató la pareja por su cuenta (sin montos)
    planner
      ? supabase.from('planner_item_costs').select('item_id, internal_cost').eq('wedding_id', weddingId)
      : Promise.resolve({ data: [], error: null }),
    planner && scope === 'wedding'
      ? supabase.rpc('couple_items_overview', { w: weddingId })
      : Promise.resolve({ data: [], error: null }),
  ])
  const error =
    itemsRes.error ?? totalsRes.error ?? paymentsRes.error ?? docsRes.error ?? costsRes.error ?? coupleRes.error
  if (error) return { error: error.message }

  return {
    items: itemsRes.data ?? [],
    totals: Object.fromEntries((totalsRes.data ?? []).map((t) => [t.id as string, t])),
    payments: groupBy(paymentsRes.data ?? [], (p) => p.item_id),
    docs: groupBy(docsRes.data ?? [], (a) => a.item_id),
    costs: Object.fromEntries((costsRes.data ?? []).map((c) => [c.item_id, c.internal_cost])),
    coupleItems: coupleRes.data ?? [],
  }
}

// Lista de gastos con sus pagos y documentos. La usan Gastos (boda) y Luna de miel.
export default function ExpenseBoard({
  scope,
  onTotals,
}: {
  scope: Scope
  /** Avisa los totales cada vez que cargan (p. ej. para el resumen del viaje) */
  onTotals?: (totals: ItemTotal[]) => void
}) {
  const { wedding, access, requests, reloadRequests, reloadWedding, live } = useOutletContext<WeddingContext>()
  // Solicitudes pendientes por servicio, y una marca que cambia al aprobarse alguna (el servicio cambió)
  const pendingByItem = groupBy(
    requests.filter((r) => r.status === 'pending' && r.item_id),
    (r) => r.item_id as string,
  )
  const approvedCount = requests.filter((r) => r.status === 'approved').length
  // null = cerrado; 'new' = pedir un servicio nuevo; un gasto = pedir un cambio a ese servicio
  const [requesting, setRequesting] = useState<BudgetItem | 'new' | null>(null)
  const planner = access.role === 'planner'
  // Con planner, los pagos de la pareja a servicios que vienen del planner llevan comprobante
  const receiptRequired = (item: BudgetItem) => !planner && !!wedding.planner_id && item.from_planner
  const text = planner ? plannerText : scopeText[scope]
  const trip = scope === 'honeymoon'
  // Servicios que la pareja pidió y el planner aún no aprueba: se ven en la lista sin sumar
  const pendingNew = trip ? [] : requests.filter((r) => r.status === 'pending' && r.kind === 'item_new')
  // Abonos que la pareja avisó y el planner aún no confirma
  const pendingAbonos = trip ? [] : requests.filter((r) => r.status === 'pending' && r.kind === 'account_payment')
  const pendingAbonoTotal = pendingAbonos.reduce((s, r) => s + Number(changesOf(r).amount ?? 0), 0)
  // Pedir que quiten un servicio del planner, y borrar un gasto propio
  const [askingDelete, setAskingDelete] = useState<BudgetItem | null>(null)
  const [removingItem, setRemovingItem] = useState<BudgetItem | null>(null)
  const [removing, setRemoving] = useState(false)
  const canAskService = !planner && !trip && !!wedding.planner_id
  // El planner carga servicios desde su catálogo
  const canApplyPackage = planner && !trip && access.canManage
  const [applyingPackage, setApplyingPackage] = useState(false)
  const [items, setItems] = useState<BudgetItem[]>([])
  const [totalsByItem, setTotalsByItem] = useState<Record<string, ItemTotal>>({})
  const [paymentsByItem, setPaymentsByItem] = useState<Record<string, Payment[]>>({})
  const [docsByItem, setDocsByItem] = useState<Record<string, Attachment[]>>({})
  // Las categorías que ya usan en esta lista (boda o viaje), para elegir de ellas al registrar otro
  const categories = useMemo(() => [...new Set(items.map((i) => i.category).filter((c): c is string => !!c))], [items])
  const [costsByItem, setCostsByItem] = useState<Record<string, number | null>>({})
  const [coupleItems, setCoupleItems] = useState<CoupleItem[]>([])
  // Comprobante en el formulario del pago: archivo nuevo y los que se van a quitar
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptsToRemove, setReceiptsToRemove] = useState<Set<string>>(new Set())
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
  // Catálogo del planner para sugerir servicios; se carga la primera vez que abre el formulario
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null)
  const wantsCatalog = planner && !trip && showCreate && catalog === null
  useEffect(() => {
    if (!wantsCatalog) return
    let cancelled = false
    fetchPackages().then((res) => {
      if (!cancelled) setCatalog(buildCatalog(res.packages))
    })
    return () => {
      cancelled = true
    }
  }, [wantsCatalog])
  const [newItem, setNewItem] = useState<ItemInput>(emptyItemInput)
  const [anticipoAmount, setAnticipoAmount] = useState('')
  const [anticipoPaidOn, setAnticipoPaidOn] = useState('')
  const [anticipoPaidBy, setAnticipoPaidBy] = useState('')
  const [anticipoPayerType, setAnticipoPayerType] = useState<'couple' | 'third_party'>('couple')
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)

  // El resumen cuenta lo propio: al planner no se le suman los gastos que le comparte la pareja
  const ownItems = planner ? items.filter((i) => canEdit(i, access)) : items
  const grandTotal = ownItems.reduce((sum, i) => sum + (totalsByItem[i.id]?.total ?? 0), 0)

  // Cuentas para abonar sin concepto: todo lo propio, o lo de un mismo proveedor (si tiene 2 gastos o más).
  // Solo lo que le falta pagar a la pareja; los acumulativos no tienen un total fijo.
  const [abonando, setAbonando] = useState(false)
  const accounts = useMemo<Account[]>(() => {
    if (trip) return []
    const open = items
      .filter((i) => canEdit(i, access) && i.pricing_model !== 'open')
      .map((i) => {
        const t = totalsByItem[i.id]
        return { item: i, remaining: Math.max((t?.couple_share ?? 0) - (t?.paid_by_couple ?? 0), 0) }
      })
      .filter((x) => x.remaining > 0)
    const make = (key: string, label: string, list: typeof open): Account => ({
      key,
      label,
      itemIds: list.map((x) => x.item.id),
      remaining: list.reduce((s, x) => s + x.remaining, 0),
    })
    const byVendor = groupBy(
      open.filter((x) => x.item.vendor?.trim()),
      (x) => x.item.vendor!.trim().toLowerCase(),
    )
    const vendors = Object.entries(byVendor)
      .filter(([, list]) => list.length >= 2)
      .map(([k, list]) => make(`v:${k}`, list[0].item.vendor!.trim(), list))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'))
    const own =
      open.length >= 2 ? [make('all', planner ? 'Todos tus servicios' : 'Todos sus gastos', open), ...vendors] : vendors

    // La pareja también abona a lo del planner, pero él lo confirma. Lo ya avisado no se vuelve a ofrecer.
    if (planner || !wedding.planner_id) return own
    const plannerOpen = items
      .filter((i) => i.owner === 'planner' && i.pricing_model !== 'open')
      .map((i) => {
        const t = totalsByItem[i.id]
        return { item: i, remaining: Math.max((t?.couple_share ?? 0) - (t?.paid_by_couple ?? 0), 0) }
      })
      .filter((x) => x.remaining > 0)
    const plannerAccount = make('planner', `Servicios de ${access.plannerName ?? 'su planner'}`, plannerOpen)
    plannerAccount.remaining = Math.max(plannerAccount.remaining - pendingAbonoTotal, 0)
    plannerAccount.request = true
    return plannerAccount.remaining > 0 ? [plannerAccount, ...own] : own
  }, [trip, items, totalsByItem, access, planner, wedding.planner_id, pendingAbonoTotal])

  // Borrar un gasto propio: primero sus archivos (la base borra pagos y registros sola)
  async function removeItem() {
    if (!removingItem) return
    setError(null)
    setRemoving(true)
    const docsError = await deleteItemDocuments(removingItem.id)
    const { error } = docsError
      ? { error: { message: docsError } }
      : await supabase.from('budget_items').delete().eq('id', removingItem.id)
    setRemoving(false)
    if (error) return setError(error.message)
    setRemovingItem(null)
    setEditingId(null)
    setExpanded(null)
    await loadAll()
  }

  const applyData = useCallback(
    (data: ExpensesData) => {
      if ('error' in data) return setError(data.error)
      setItems(data.items)
      setTotalsByItem(data.totals)
      setPaymentsByItem(data.payments)
      setDocsByItem(data.docs)
      setCostsByItem(data.costs)
      setCoupleItems(data.coupleItems)
      setLoaded(true)
      onTotals?.(Object.values(data.totals))
    },
    [onTotals],
  )

  // Recarga después de guardar o borrar algo
  async function loadAll() {
    applyData(await fetchExpenses(wedding.id, scope, access))
  }

  useEffect(() => {
    // Si cambian de boda antes de que llegue la respuesta, se ignora la anterior
    let cancelled = false
    fetchExpenses(wedding.id, scope, access).then((data) => {
      if (!cancelled) applyData(data)
    })
    return () => {
      cancelled = true
    }
  }, [wedding.id, scope, access, applyData, approvedCount, live])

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
        value.pricing_model !== 'open' && value.settle_days_before_event
          ? Number(value.settle_days_before_event)
          : null,
      booking_ref: value.booking_ref.trim() || null,
      service_date: value.service_date || null,
      share_amounts: value.share_amounts,
      min_guests:
        value.pricing_model === 'per_guest' && Number(value.min_guests) > 0
          ? Math.floor(Number(value.min_guests))
          : null,
      // Lo paga la pareja: el gasto es de ella y queda compartido con el planner (la base lo valida)
      ...(planner && value.couple_pays && { owner: 'couple', share_amounts: true }),
    }
  }

  // El costo interno vive aparte para que la pareja nunca lo pueda leer
  async function saveInternalCost(itemId: string, value: ItemInput) {
    if (!planner || value.couple_pays) return null
    const { error } = await supabase.from('planner_item_costs').upsert({
      item_id: itemId,
      wedding_id: wedding.id,
      internal_cost: value.internal_cost ? Number(value.internal_cost) : null,
      updated_at: new Date().toISOString(),
    })
    return error?.message ?? null
  }

  // Planner: si el servicio ya está en la boda, primero decide si deja el actual o lo cambia por el nuevo
  const [duplicate, setDuplicate] = useState<BudgetItem | null>(null)

  function handleCreateItem(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const dup = planner ? items.find((i) => conceptKey(i.concept) === conceptKey(newItem.concept)) : undefined
    if (dup) return setDuplicate(dup)
    createItem()
  }

  function resetNewItem() {
    setNewItem(emptyItemInput)
    setAnticipoAmount('')
    setAnticipoPaidOn('')
    setAnticipoPaidBy('')
    setAnticipoPayerType('couple')
  }

  // Dejar el actual: no se agrega nada y se muestra el que ya estaba
  function keepDuplicate() {
    if (!duplicate) return
    setExpanded(duplicate.id)
    setDuplicate(null)
    setShowCreate(false)
    resetNewItem()
  }

  // Cambiar por el nuevo: se actualiza el que ya estaba (conserva sus pagos y documentos)
  async function replaceDuplicate() {
    if (!duplicate) return
    setCreating(true)
    const {
      owner: _o,
      share_amounts: _s,
      ...row
    } = itemInputToRow(newItem) as ReturnType<typeof itemInputToRow> & { owner?: string }
    const { error } = await supabase.from('budget_items').update(row).eq('id', duplicate.id)
    if (!error) await saveInternalCost(duplicate.id, newItem)
    setCreating(false)
    if (error) return setError(error.message)
    const id = duplicate.id
    setDuplicate(null)
    setShowCreate(false)
    resetNewItem()
    await loadAll()
    setExpanded(id)
  }

  async function createItem() {
    setError(null)
    setCreating(true)

    const { data, error } = await supabase
      .from('budget_items')
      .insert({ wedding_id: wedding.id, scope, ...itemInputToRow(newItem) })
      .select()
      .single()

    if (error) {
      setError(error.message)
      setCreating(false)
      return
    }

    const costError = await saveInternalCost(data.id, newItem)
    if (costError) setError(costError)

    // Si lo paga la pareja, sus pagos los registra ella
    if (anticipoAmount && !(planner && newItem.couple_pays)) {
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

    resetNewItem()
    await loadAll()
    setCreating(false)
    setShowCreate(false)
    // Queda abierto para que se vea dónde registrar pagos y subir el contrato
    setExpanded(data.id)
  }

  function openCreate() {
    setError(null)
    setShowCreate(true)
  }

  function startEdit(item: BudgetItem) {
    setError(null)
    setEditingId(item.id)
    setEditValue(itemToInput(item, costsByItem[item.id]))
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault()
    if (!editingId) return
    setError(null)
    setSaving(true)

    const { error } = await supabase.from('budget_items').update(itemInputToRow(editValue)).eq('id', editingId)

    const costError = error ? null : await saveInternalCost(editingId, editValue)
    if (error || costError) setError(error?.message ?? costError)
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

  const receiptsOf = (paymentId: string | null) =>
    paymentId
      ? Object.values(docsByItem)
          .flat()
          .filter((a) => a.payment_id === paymentId)
      : []

  function openAddPayment(item: BudgetItem) {
    setError(null)
    setPaymentValue(newPaymentInput())
    setReceiptFile(null)
    setReceiptsToRemove(new Set())
    setPaymentDialog({ item, paymentId: null })
  }

  function openEditPayment(item: BudgetItem, p: Payment) {
    setError(null)
    setPaymentValue(paymentToInput(p))
    setReceiptFile(null)
    setReceiptsToRemove(new Set())
    setPaymentDialog({ item, paymentId: p.id })
  }

  async function handleSavePayment(e: FormEvent) {
    e.preventDefault()
    if (!paymentDialog) return
    setError(null)
    const row = paymentInputToRow(paymentValue)
    if (
      row.paid_on &&
      receiptRequired(paymentDialog.item) &&
      !receiptFile &&
      receiptsOf(paymentDialog.paymentId).every((a) => receiptsToRemove.has(a.id))
    ) {
      return setError('Sube el comprobante del pago para que tu planner lo pueda confirmar.')
    }
    setSavingPayment(true)

    let paymentId = paymentDialog.paymentId
    if (paymentId) {
      const { error } = await supabase.from('payments').update(row).eq('id', paymentId)
      if (error) {
        setSavingPayment(false)
        return setError(error.message)
      }
    } else {
      const { data, error } = await supabase
        .from('payments')
        .insert({ ...row, wedding_id: wedding.id, item_id: paymentDialog.item.id })
        .select('id')
        .single()
      if (error) {
        setSavingPayment(false)
        return setError(error.message)
      }
      paymentId = data.id
      // Si el comprobante falla, el pago ya existe: se sigue editando en lugar de duplicarlo
      setPaymentDialog({ ...paymentDialog, paymentId })
    }

    let docError = await deleteDocuments(receiptsOf(paymentId).filter((a) => receiptsToRemove.has(a.id)))
    if (!docError && receiptFile) {
      try {
        await uploadDocument(receiptFile, {
          weddingId: wedding.id,
          itemId: paymentDialog.item.id,
          paymentId,
          kind: 'receipt',
        })
      } catch (err) {
        docError = err instanceof Error ? err.message : 'No se pudo subir el comprobante.'
      }
    }

    setSavingPayment(false)
    await loadAll()
    if (docError) return setError(`El pago se guardó, pero el comprobante no: ${docError}`)
    setPaymentDialog(null)
  }

  function askDeletePayment(item: BudgetItem, p: Payment) {
    setError(null)
    setDeleting({ item, payment: p })
  }

  // Las partes de un abono a cuenta se borran juntas: borrar solo una dejaría el abono a medias
  const abonoId = deleting?.payment.account_payment_id ?? null
  const abonoParts = abonoId
    ? items.flatMap((i) => (paymentsByItem[i.id] ?? []).filter((p) => p.account_payment_id === abonoId))
    : []

  async function handleDeletePayment() {
    if (!deleting) return
    setSavingPayment(true)
    // Sus comprobantes se borran también (archivos incluidos)
    const parts = abonoId ? abonoParts : [deleting.payment]
    const docError = await deleteDocuments(parts.flatMap((p) => receiptsOf(p.id)))
    const { error } = docError
      ? { error: { message: docError } }
      : abonoId
        ? await supabase.from('payments').delete().eq('account_payment_id', abonoId)
        : await supabase.from('payments').delete().eq('id', deleting.payment.id)
    setSavingPayment(false)
    if (error) setError(error.message)
    else {
      setDeleting(null)
      await loadAll()
    }
  }

  return (
    <div className="expenses-page">
      {ownItems.length > 0 && (
        <div className="page-head">
          <p className="page-summary">
            {ownItems.length} {ownItems.length === 1 ? text.count[0] : text.count[1]} · Total{' '}
            <strong>{formatMoney(grandTotal, wedding.currency)}</strong>
          </p>
          <div className="page-actions">
            {canApplyPackage && (
              <button type="button" className="secondary btn-icon" onClick={() => setApplyingPackage(true)}>
                <Package size={18} /> Aplicar paquete
              </button>
            )}
            {canAskService && (
              <button type="button" className="secondary btn-icon" onClick={() => setRequesting('new')}>
                <MessageSquarePlus size={18} /> Pedir un servicio
              </button>
            )}
            {accounts.length > 0 && (
              <button type="button" className="secondary btn-icon" onClick={() => setAbonando(true)}>
                <Wallet size={18} /> Abonar a cuenta
              </button>
            )}
            <button type="button" className="btn-icon" onClick={openCreate}>
              <Plus size={18} /> {text.newButton}
            </button>
          </div>
        </div>
      )}
      {error && !showCreate && !editingId && !paymentDialog && !deleting && !removingItem && (
        <p className="error">{error}</p>
      )}

      {pendingAbonos.length > 0 && (
        <p className="readonly-note abono-pending-note">
          <Clock size={14} aria-hidden />
          <span>
            {planner
              ? `La pareja avisó ${pendingAbonos.length === 1 ? 'un abono' : `${pendingAbonos.length} abonos`} por ${formatMoney(pendingAbonoTotal, wedding.currency)}. Confírmalo cuando te llegue el dinero.`
              : `${formatMoney(pendingAbonoTotal, wedding.currency)} en abonos por confirmar por ${access.plannerName ?? 'su planner'}.`}
          </span>
          <Link to={`/weddings/${wedding.id}/solicitudes`}>{planner ? 'Revisar' : 'Ver'}</Link>
        </p>
      )}

      {!trip && wedding.planner_id && (
        <CreditsNote
          weddingId={wedding.id}
          currency={wedding.currency}
          canApply={planner && access.canManage}
          plannerName={access.plannerName}
          live={live}
          onApplied={loadAll}
        />
      )}

      <ul className="expense-list">
        {items.map((item) => {
          const totals = totalsByItem[item.id]
          const payments = paymentsByItem[item.id] ?? []
          const isOpen = expanded === item.id
          const docs = docsByItem[item.id] ?? []
          const suggestedDue = liquidationDate(item.settle_days_before_event, baseDate(scope, wedding))
          const total = totals?.total ?? 0
          const paid = totals?.paid ?? 0
          const cumulative = item.pricing_model === 'open'
          const estimate = cumulative ? (item.amount ?? 0) : 0
          const overEstimate = estimate > 0 && total > estimate ? total - estimate : 0
          // Acumulativo: la barra se mide contra el estimado; sin estimado no hay barra
          const target = cumulative ? estimate : total
          const pct = target > 0 ? Math.min((paid / target) * 100, 100) : 0
          const remainingTotal = cumulative ? 0 : Math.max(total - paid, 0)
          const editable = canEdit(item, access)
          // Planner: lo que le cuesta el servicio y lo que gana (la pareja nunca lo ve)
          const unitCost = planner && editable ? costsByItem[item.id] : null
          const internalCost =
            unitCost == null
              ? null
              : item.pricing_model === 'per_guest'
                ? unitCost * (wedding.guest_estimate ?? 0)
                : unitCost

          return (
            <li
              key={item.id}
              id={`gasto-${item.id}`}
              className={`expense-item ${highlightId === item.id ? 'highlight' : ''} ${editable ? 'deletable' : ''}`}
            >
              {/* Borrar directo desde la lista (con confirmación que dice qué se borra) */}
              {editable && (
                <button
                  type="button"
                  className="icon-btn expense-delete"
                  onClick={() => {
                    setError(null)
                    setRemovingItem(item)
                  }}
                  aria-label={`Borrar el gasto ${item.concept}`}
                  title="Borrar gasto"
                >
                  <Trash2 size={16} />
                </button>
              )}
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
                      {(trip
                        ? [item.category, item.vendor, item.service_date && formatDate(item.service_date)]
                        : [pricingSummary(item, wedding.guest_estimate), item.category, item.vendor, item.package_name]
                      )
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {!trip &&
                      item.pricing_model === 'per_guest' &&
                      belowMinimum(wedding.guest_estimate, item.min_guests) && (
                        <span className="min-warning">
                          <TriangleAlert size={12} aria-hidden /> Pide mínimo {item.min_guests} invitados
                        </span>
                      )}
                  </div>
                  {docs.length > 0 && (
                    <span
                      className="expense-docs"
                      title={`${docs.length} ${docs.length === 1 ? 'documento' : 'documentos'}`}
                    >
                      <Paperclip size={14} aria-hidden />
                      {docs.length}
                    </span>
                  )}
                  {(pendingByItem[item.id]?.length ?? 0) > 0 && (
                    <span className="badge badge-pending">
                      {pendingByItem[item.id].some((r) => r.kind === 'item_delete')
                        ? planner
                          ? 'Piden quitarlo'
                          : 'Por quitar'
                        : planner
                          ? 'Cambio solicitado'
                          : 'Cambio pendiente'}
                    </span>
                  )}
                  {item.owner === 'planner' && !planner && (
                    <span className="badge badge-planner" title={access.plannerName ?? undefined}>
                      <Briefcase size={12} aria-hidden /> Planner
                    </span>
                  )}
                  {planner && item.owner === 'couple' && (
                    <span className="badge badge-neutral">
                      <Eye size={12} aria-hidden /> Lo paga la pareja
                    </span>
                  )}
                  {/* Viaje: lo que importa es si ya está reservado; quién paga se ve en el detalle */}
                  {trip ? (
                    <span className={`badge ${item.booking_ref ? 'badge-paid' : 'badge-neutral'}`}>
                      {item.booking_ref ? 'Reservado' : 'Por reservar'}
                    </span>
                  ) : (
                    <span className={`badge ${responsibleBadgeClass(item, totals)}`}>
                      {responsibleLabel(item, totals)}
                    </span>
                  )}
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
                    <span>
                      {estimate > 0 ? `de ~${formatMoney(estimate, wedding.currency)} estimado` : 'Sin estimado'}
                    </span>
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="expense-detail">
                  {/* Solo datos que no se ven ya en la tarjeta */}
                  {(item.covered_by ||
                    suggestedDue ||
                    remainingTotal > 0 ||
                    item.booking_ref ||
                    internalCost !== null) && (
                    <div className="mini-stats">
                      {trip && item.booking_ref && (
                        <div className="mini-stat">
                          <span>Folio</span>
                          <strong className="booking-ref">{item.booking_ref}</strong>
                        </div>
                      )}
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
                      {internalCost !== null && (
                        <>
                          <div className="mini-stat mini-stat-private" title="Solo tú lo ves">
                            <span>
                              <Lock size={12} aria-hidden /> Tu costo
                            </span>
                            <strong>{formatMoney(internalCost, wedding.currency)}</strong>
                          </div>
                          <div className="mini-stat mini-stat-private" title="Solo tú lo ves">
                            <span>
                              <Lock size={12} aria-hidden /> Tu margen
                            </span>
                            <strong className={total - internalCost < 0 ? 'over-estimate' : ''}>
                              {formatMoney(total - internalCost, wedding.currency)}
                            </strong>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {!editable && (
                    <div className="readonly-note">
                      <Lock size={14} aria-hidden />
                      <span>
                        {planner
                          ? 'Lo paga la pareja: ves sus montos y pagos, y solo ellos lo editan.'
                          : `Lo administra ${access.plannerName ?? 'su wedding planner'}.`}
                      </span>
                      {/* La pareja pide el cambio y el planner lo aprueba (una solicitud abierta a la vez) */}
                      {!planner && !pendingByItem[item.id] && (
                        <span className="readonly-actions">
                          <button
                            type="button"
                            className="secondary btn-icon btn-sm"
                            onClick={() => setRequesting(item)}
                          >
                            <MessageSquarePlus size={16} /> Solicitar cambio
                          </button>
                          <button
                            type="button"
                            className="secondary btn-icon btn-sm"
                            onClick={() => setAskingDelete(item)}
                          >
                            <Trash2 size={16} /> Pedir que lo quiten
                          </button>
                        </span>
                      )}
                    </div>
                  )}
                  {(pendingByItem[item.id] ?? []).map((r) => (
                    <RequestCard
                      key={r.id}
                      request={r}
                      access={access}
                      currency={wedding.currency}
                      showTitle={false}
                      onChanged={() => {
                        reloadRequests()
                        loadAll()
                      }}
                    />
                  ))}
                  {editable && !planner && !trip && wedding.planner_id && (
                    <p className="readonly-note">
                      {item.share_amounts ? <Eye size={14} aria-hidden /> : <Lock size={14} aria-hidden />}
                      {item.share_amounts
                        ? 'Su planner ve los montos y pagos de este gasto.'
                        : 'Su planner solo ve el concepto, el proveedor y la categoría.'}
                    </p>
                  )}

                  <div className="payments-head">
                    <h4>Pagos</h4>
                    {editable && (
                      <div className="detail-actions">
                        <button type="button" className="secondary btn-icon" onClick={() => startEdit(item)}>
                          <Pencil size={16} /> {text.editButton}
                        </button>
                        <button type="button" className="btn-icon" onClick={() => openAddPayment(item)}>
                          <Plus size={18} /> Registrar pago
                        </button>
                      </div>
                    )}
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
                        <span className="payment-method">
                          {p.account_payment_id ? ['Abono a cuenta', p.method].filter(Boolean).join(' · ') : p.method}
                        </span>
                        <span className="payment-actions">
                          {receiptsOf(p.id).length > 0 && (
                            <button
                              type="button"
                              className="icon-btn receipt-btn"
                              onClick={async () => {
                                setError(null)
                                const err = await openDocument(receiptsOf(p.id).at(-1)!)
                                if (err) setError(err)
                              }}
                              aria-label="Ver comprobante"
                              title="Ver comprobante"
                            >
                              <Paperclip size={16} />
                            </button>
                          )}
                          {editable && (
                            <>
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
                            </>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                  {payments.length === 0 && <p className="empty-hint">Sin pagos registrados.</p>}

                  <ItemDocuments
                    weddingId={wedding.id}
                    itemId={item.id}
                    itemName={item.concept}
                    docs={docs}
                    defaultKind={(hasContract) => (trip ? 'other' : hasContract ? 'receipt' : 'contract')}
                    onChanged={loadAll}
                    readOnly={!editable}
                  />
                </div>
              )}
            </li>
          )
        })}
        {pendingNew.map((r) => (
          <PendingServiceItem
            key={r.id}
            request={r}
            open={expanded === r.id}
            onToggle={() => setExpanded(expanded === r.id ? null : r.id)}
            wedding={wedding}
            access={access}
            onChanged={() => {
              reloadRequests()
              loadAll()
            }}
          />
        ))}
      </ul>

      {coupleItems.length > 0 && (
        <section className="card couple-items">
          <header className="card-head">
            <div className="icon-bubble icon-couple">
              <Lock size={18} />
            </div>
            <div>
              <h3>Lo que la pareja contrató por su cuenta</h3>
              <p className="card-caption">Sus montos y pagos son privados; aquí ves qué es y con quién.</p>
            </div>
          </header>
          <ul className="couple-items-list">
            {coupleItems.map((c) => (
              <li key={c.id}>
                <strong>{c.concept}</strong>
                <span>
                  {[c.vendor, c.category, c.service_date && formatDate(c.service_date)].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {loaded && ownItems.length === 0 && (
        <section className="card empty-state">
          <div className="icon-bubble icon-couple">{trip ? <Plane size={22} /> : <Receipt size={22} />}</div>
          <h3>{text.emptyTitle}</h3>
          <p className="card-caption">{text.emptyCaption}</p>
          <div className="empty-actions">
            {canApplyPackage && (
              <button type="button" className="secondary btn-icon" onClick={() => setApplyingPackage(true)}>
                <Package size={18} /> Aplicar un paquete
              </button>
            )}
            {canAskService && (
              <button type="button" className="secondary btn-icon" onClick={() => setRequesting('new')}>
                <MessageSquarePlus size={18} /> Pedir un servicio
              </button>
            )}
            <button type="button" className="btn-icon" onClick={openCreate}>
              <Plus size={18} /> {text.emptyButton}
            </button>
          </div>
        </section>
      )}

      <Modal
        open={duplicate !== null}
        onClose={() => setDuplicate(null)}
        title="Este servicio ya está en la boda"
        subtitle={duplicate?.concept}
      >
        {duplicate && (
          <>
            <div className="modal-body">
              {error && <p className="error">{error}</p>}
              <dl className="confirm-summary">
                <dt>Actual</dt>
                <dd>
                  {formatMoney(totalsByItem[duplicate.id]?.total, wedding.currency)} ·{' '}
                  {pricingSummary(duplicate, wedding.guest_estimate)}
                </dd>
                <dt>Nuevo</dt>
                <dd>
                  {newItem.amount ? formatMoney(Number(newItem.amount), wedding.currency) : 'Sin monto'}
                  {newItem.pricing_model === 'per_guest' ? ' por invitado' : ''}
                </dd>
              </dl>
              <p className="field-hint">
                {duplicate.owner === 'planner'
                  ? 'Si lo cambias, se actualiza el que ya estaba y conserva sus pagos y documentos.'
                  : 'El actual lo paga la pareja, así que no puedes cambiarlo. Puedes dejarlo o agregar el nuevo aparte.'}
              </p>
            </div>
            <footer className="modal-foot">
              <button type="button" className="secondary" onClick={keepDuplicate} disabled={creating}>
                Dejar el actual
              </button>
              {duplicate.owner === 'planner' ? (
                <button type="button" onClick={replaceDuplicate} disabled={creating}>
                  {creating ? 'Guardando...' : 'Cambiar por el nuevo'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDuplicate(null)
                    createItem()
                  }}
                  disabled={creating}
                >
                  Agregar aparte
                </button>
              )}
            </footer>
          </>
        )}
      </Modal>

      {canApplyPackage && (
        <ApplyPackageDialog
          open={applyingPackage}
          wedding={wedding}
          existing={items.map((i) => ({ concept: i.concept, owner: i.owner, total: totalsByItem[i.id]?.total ?? 0 }))}
          onClose={() => setApplyingPackage(false)}
          onApplied={loadAll}
          onEstimateSaved={reloadWedding}
        />
      )}

      <AccountPaymentDialog
        open={abonando}
        weddingId={wedding.id}
        currency={wedding.currency}
        accounts={accounts}
        plannerName={access.plannerName}
        asPlanner={planner}
        onClose={() => setAbonando(false)}
        onSaved={(requested) => (requested ? reloadRequests() : loadAll())}
      />

      <DeleteRequestDialog
        item={askingDelete}
        total={askingDelete ? (totalsByItem[askingDelete.id]?.total ?? 0) : 0}
        paid={askingDelete ? (totalsByItem[askingDelete.id]?.paid ?? 0) : 0}
        currency={wedding.currency}
        weddingId={wedding.id}
        plannerName={access.plannerName}
        onClose={() => setAskingDelete(null)}
        onSent={reloadRequests}
      />

      <ConfirmDialog
        open={removingItem !== null}
        title={planner ? '¿Borrar este servicio?' : '¿Borrar este gasto?'}
        subtitle={removingItem?.concept}
        confirmLabel="Borrar"
        danger
        busy={removing}
        error={removingItem ? error : null}
        onConfirm={removeItem}
        onClose={() => setRemovingItem(null)}
      >
        {removingItem && (
          <>
            {(() => {
              const pays = paymentsByItem[removingItem.id] ?? []
              const paidTotal = pays.filter((p) => p.paid_on).reduce((s, p) => s + Number(p.amount), 0)
              const docs = docsByItem[removingItem.id]?.length ?? 0
              const parts = [
                pays.length > 0 && `${pays.length} ${pays.length === 1 ? 'pago' : 'pagos'}`,
                docs > 0 && `${docs} ${docs === 1 ? 'documento' : 'documentos'}`,
              ].filter(Boolean)
              return (
                <p>
                  {parts.length > 0
                    ? `También se borran: ${parts.join(' y ')}${paidTotal > 0 ? ` (${formatMoney(paidTotal, wedding.currency)} ya pagados)` : ''}.`
                    : 'Aún no tiene pagos ni documentos.'}
                </p>
              )
            })()}
            <p className="warning-note form-note">Esta acción no se puede deshacer.</p>
          </>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleting !== null}
        title={abonoId ? '¿Borrar este abono?' : '¿Borrar este pago?'}
        subtitle={abonoId ? 'Abono a cuenta' : deleting?.item.concept}
        confirmLabel={abonoId ? 'Borrar abono' : 'Borrar pago'}
        danger
        busy={savingPayment}
        error={error}
        onConfirm={handleDeletePayment}
        onClose={() => setDeleting(null)}
      >
        {deleting && abonoId && (
          <>
            <p>
              Se repartió en {abonoParts.length} {abonoParts.length === 1 ? 'gasto' : 'gastos'}; se borran todas sus
              partes.
            </p>
            <dl className="confirm-summary">
              {abonoParts.map((p) => (
                <div key={p.id} className="confirm-summary-row">
                  <dt>{items.find((i) => i.id === p.item_id)?.concept}</dt>
                  <dd>{formatMoney(p.amount, wedding.currency)}</dd>
                </div>
              ))}
              <div className="confirm-summary-row">
                <dt>Total del abono</dt>
                <dd>
                  <strong>
                    {formatMoney(
                      abonoParts.reduce((s, p) => s + p.amount, 0),
                      wedding.currency,
                    )}
                  </strong>
                </dd>
              </div>
            </dl>
            <p className="confirm-warning">
              Esta acción no se puede deshacer. Los pagos agendados que el abono había cubierto no se vuelven a crear.
            </p>
          </>
        )}
        {deleting && !abonoId && (
          <>
            <dl className="confirm-summary">
              <dt>Monto</dt>
              <dd>{formatMoney(deleting.payment.amount, wedding.currency)}</dd>
              <dt>{deleting.payment.paid_on ? 'Pagó' : 'Paga'}</dt>
              <dd>
                {deleting.payment.payer_type === 'third_party' ? deleting.payment.paid_by || 'Un tercero' : 'La pareja'}
              </dd>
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

      <RequestDialog
        open={requesting !== null}
        onClose={() => setRequesting(null)}
        item={requesting === 'new' ? null : requesting}
        weddingId={wedding.id}
        plannerName={access.plannerName}
        onSent={reloadRequests}
      />

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title={text.createTitle}>
        <form onSubmit={handleCreateItem} className="modal-form">
          <div className="modal-body">
            {error && <p className="error">{error}</p>}
            <ItemFields
              value={newItem}
              onChange={setNewItem}
              wedding={wedding}
              scope={scope}
              access={access}
              // Mismo campo mientras carga el catálogo, para no perder el foco al llegar
              catalog={planner && !trip ? (catalog ?? []) : undefined}
              categories={categories}
            />

            {!(planner && newItem.couple_pays) && (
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
            )}
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setShowCreate(false)}>
              Cancelar
            </button>
            <button type="submit" disabled={creating}>
              {creating ? 'Guardando...' : text.createSubmit}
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
              <ReceiptField
                existing={receiptsOf(paymentDialog.paymentId)}
                removing={receiptsToRemove}
                onToggleRemove={(id) => {
                  const next = new Set(receiptsToRemove)
                  if (next.has(id)) next.delete(id)
                  else next.add(id)
                  setReceiptsToRemove(next)
                }}
                file={receiptFile}
                onFile={setReceiptFile}
                required={paymentValue.status === 'paid' && receiptRequired(paymentDialog.item)}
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

      <Modal open={editingId !== null} onClose={() => setEditingId(null)} title={text.editTitle}>
        <form onSubmit={handleSaveEdit} className="modal-form">
          <div className="modal-body">
            {error && <p className="error">{error}</p>}
            <ItemFields
              value={editValue}
              onChange={setEditValue}
              wedding={wedding}
              scope={scope}
              access={access}
              categories={categories}
              editing
            />
          </div>
          <footer className="modal-foot">
            <button
              type="button"
              className="link danger-link"
              onClick={() => {
                const item = items.find((i) => i.id === editingId) ?? null
                setError(null)
                setEditingId(null)
                setRemovingItem(item)
              }}
            >
              <Trash2 size={15} aria-hidden /> Borrar gasto
            </button>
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
