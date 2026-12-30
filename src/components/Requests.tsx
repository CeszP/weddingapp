import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Check, CircleCheck, Clock, MessageSquare, Paperclip, X } from 'lucide-react'
import Modal from './Modal'
import { cancelRequest, changeRows, createRequest, requestFields, resolveRequest, statusLabels } from '../lib/requests'
import { changesOf } from '../lib/requests'
import { abonoAttachment, deleteItemDocuments, openDocument } from '../lib/documents'
import { supabase } from '../lib/supabase'
import AllocateDialog, { allocateError } from './AllocateDialog'
import { formatMoney } from '../lib/money'
import { areaLabels } from '../lib/locks'
import type { Area } from '../lib/locks'
import type { ChangeRequest, Changes, RequestStatus } from '../lib/requests'
import type { Access } from '../lib/roles'
import type { Database } from '../lib/database.types'

type BudgetItem = Database['public']['Tables']['budget_items']['Row']

const statusClass: Record<RequestStatus, string> = {
  pending: 'badge-pending',
  approved: 'badge-paid',
  rejected: 'badge-overdue',
  cancelled: 'badge-neutral',
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })

const beforeOf = (r: ChangeRequest) =>
  r.before && typeof r.before === 'object' && !Array.isArray(r.before) ? (r.before as Record<string, unknown>) : {}

// Aprobar: qué dice el botón y qué hace la app antes de pedirle a la base que lo aplique
function approveLabel(r: ChangeRequest, hasRows: boolean) {
  if (r.kind === 'item_new') return 'Aprobar y agregar'
  if (r.kind === 'item_delete') return 'Aprobar y quitar'
  if (r.kind === 'account_payment') return 'Confirmar abono'
  return hasRows ? 'Aprobar y aplicar' : 'Marcar como atendida'
}

async function approve(r: ChangeRequest) {
  // Los archivos del servicio se borran antes: después ya no habría permiso para tocarlos
  if (r.kind === 'item_delete' && r.item_id) {
    const err = await deleteItemDocuments(r.item_id)
    if (err) return err
  }
  return resolveRequest(r.id, true, '')
}

export function requestTitle(r: ChangeRequest) {
  const c = changesOf(r)
  if (r.kind === 'item_new') return `Servicio nuevo: ${String(c.concept ?? '')}`
  if (r.kind === 'item_delete') return `Quitar ${r.item?.concept ?? String(beforeOf(r).concept ?? 'un servicio')}`
  if (r.kind === 'account_payment') return 'Abono a cuenta'
  if (r.kind === 'area_note') return `Cambio en ${(areaLabels[c.area as Area] ?? 'la boda').toLowerCase()}`
  if (r.kind === 'menu_choice') return `Platillo de ${String(c.guest_name ?? 'un invitado')}`
  return `Cambio en ${r.item?.concept ?? 'un servicio'}`
}

// Una solicitud con su antes → después. El planner la aprueba o rechaza; quien la pidió la puede retirar.
export function RequestCard({
  request: r,
  access,
  currency,
  onChanged,
  showTitle = true,
}: {
  request: ChangeRequest
  access: Access
  currency: string
  onChanged: () => void
  showTitle?: boolean
}) {
  const [rejecting, setRejecting] = useState(false)
  const [response, setResponse] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const status = r.status as RequestStatus
  const rows = changeRows(r, currency)
  const pending = status === 'pending'
  const canResolve = pending && access.role === 'planner' && access.canManage
  const canCancel = pending && access.role === 'couple'
  // Abono avisado: el planner ve el comprobante y decide a dónde va
  const [allocating, setAllocating] = useState(false)
  const changes = changesOf(r)
  const receipt = r.kind === 'account_payment' ? abonoAttachment(changes as Record<string, string>) : null
  const abonoItems = Array.isArray(changes.items) ? (changes.items as string[]) : null

  async function run(action: () => Promise<string | null>) {
    setError(null)
    setBusy(true)
    const err = await action()
    setBusy(false)
    if (err) return setError(err)
    setRejecting(false)
    onChanged()
  }

  return (
    <article className={`request-card ${status}`}>
      <header className="request-head">
        {(showTitle || r.kind === 'item_delete') && <h4>{requestTitle(r)}</h4>}
        <span className={`badge ${statusClass[status]}`}>
          {pending ? (
            <Clock size={12} aria-hidden />
          ) : status === 'approved' ? (
            <CircleCheck size={12} aria-hidden />
          ) : null}
          {statusLabels[status]}
        </span>
        <span className="request-date">Pidió la pareja · {shortDate(r.created_at)}</span>
      </header>

      {rows.length > 0 && (
        <dl className="request-diff">
          {rows.map((row) => (
            <div key={row.key}>
              <dt>{row.label}</dt>
              <dd>
                {row.before !== null && (
                  <>
                    <span className="diff-before">{row.before}</span>
                    <ArrowRight size={14} aria-label="cambia a" />
                  </>
                )}
                <strong>{row.after}</strong>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {r.message && (
        <p className="request-message">
          <MessageSquare size={14} aria-hidden /> {r.message}
        </p>
      )}

      {!pending && r.response && (
        <p className="request-response">
          <strong>{access.role === 'planner' ? 'Tu respuesta' : (access.plannerName ?? 'Planner')}:</strong>{' '}
          {r.response}
        </p>
      )}

      {canResolve && r.kind === 'item_delete' && (
        <p className="form-note warning-note">Al aprobar se borra el servicio con sus pagos y documentos.</p>
      )}
      {receipt && (
        <button type="button" className="secondary btn-icon request-receipt" onClick={() => openDocument(receipt)}>
          <Paperclip size={16} /> Ver comprobante
        </button>
      )}
      {canResolve && r.kind === 'account_payment' && (
        <p className="form-note">
          Revisa el comprobante y confírmalo cuando te llegue el dinero. Puedes repartirlo solo o dejarlo en el fondo
          para destinarlo después.
        </p>
      )}
      {r.kind === 'account_payment' && (
        <AllocateDialog
          open={allocating}
          weddingId={r.wedding_id}
          currency={currency}
          amount={Number(changes.amount) || 0}
          title="Confirmar abono"
          allowCredit
          itemIds={abonoItems && abonoItems.length ? abonoItems : null}
          confirmLabel="Confirmar abono"
          onConfirm={async (mode, allocation) => {
            const { error } = await supabase.rpc('resolve_account_payment', {
              p_id: r.id,
              p_mode: mode,
              p_allocation: allocation ?? undefined,
            })
            if (error) return allocateError(error.message)
            onChanged()
            return null
          }}
          onClose={() => setAllocating(false)}
        />
      )}

      {error && <p className="error">{error}</p>}

      {canResolve && !rejecting && (
        <div className="request-actions">
          <button type="button" className="secondary btn-icon" onClick={() => setRejecting(true)} disabled={busy}>
            <X size={16} /> Rechazar
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => (r.kind === 'account_payment' ? setAllocating(true) : run(() => approve(r)))}
            disabled={busy}
          >
            <Check size={16} /> {busy ? 'Guardando...' : approveLabel(r, rows.length > 0)}
          </button>
        </div>
      )}
      {canResolve && rejecting && (
        <div className="request-reject">
          <label>
            Motivo (lo verá la pareja)
            <textarea
              rows={2}
              value={response}
              onChange={(e) => setResponse(e.target.value)}
              placeholder="Opcional: p. ej. el proveedor ya no permite cambios"
              data-autofocus
            />
          </label>
          <div className="request-actions">
            <button type="button" className="secondary" onClick={() => setRejecting(false)} disabled={busy}>
              Volver
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => run(() => resolveRequest(r.id, false, response))}
              disabled={busy}
            >
              {busy ? 'Guardando...' : 'Rechazar solicitud'}
            </button>
          </div>
        </div>
      )}
      {canCancel && (
        <p className="request-cancel">
          Esperando respuesta de {access.plannerName ?? 'su planner'}.{' '}
          <button type="button" className="link" onClick={() => run(() => cancelRequest(r.id))} disabled={busy}>
            Retirar solicitud
          </button>
        </p>
      )}
    </article>
  )
}

type FormValue = Record<(typeof requestFields)[number], string>

const pricingOptions = [
  ['fixed', 'Monto fijo'],
  ['per_guest', 'Por invitado'],
  ['open', 'Acumulativo'],
] as const

function itemValue(item: BudgetItem | null): FormValue {
  return {
    concept: item?.concept ?? '',
    vendor: item?.vendor ?? '',
    category: item?.category ?? '',
    pricing_model: item?.pricing_model ?? 'fixed',
    amount: item?.amount?.toString() ?? '',
    settle_days_before_event: item?.settle_days_before_event?.toString() ?? '',
  }
}

// Texto del formulario → valor guardado (números como número, vacío como null)
function normalize(field: keyof FormValue, v: string): string | number | null {
  const t = v.trim()
  if (field === 'amount') return t ? Number(t) : null
  if (field === 'settle_days_before_event') return t ? Math.trunc(Number(t)) : null
  return t || null
}

// La pareja pide un cambio a un servicio del planner (item) o un servicio nuevo (item = null)
export function RequestDialog({
  open,
  onClose,
  item,
  weddingId,
  plannerName,
  onSent,
}: {
  open: boolean
  onClose: () => void
  item: BudgetItem | null
  weddingId: string
  plannerName: string | null
  onSent: () => void
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? 'Solicitar cambio' : 'Pedir un servicio'}
      subtitle={item ? item.concept : `Se lo pedimos a ${plannerName ?? 'su planner'}`}
    >
      {open && (
        <RequestForm item={item} weddingId={weddingId} plannerName={plannerName} onClose={onClose} onSent={onSent} />
      )}
    </Modal>
  )
}

function RequestForm(props: {
  item: BudgetItem | null
  weddingId: string
  plannerName: string | null
  onClose: () => void
  onSent: () => void
}) {
  const { item, weddingId, plannerName, onClose, onSent } = props
  const original = itemValue(item)
  const [value, setValue] = useState<FormValue>(original)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<FormValue>) => setValue({ ...value, ...patch })

  // Solo viaja lo que cambió respecto al servicio actual
  const changes: Changes = {}
  for (const f of requestFields) {
    const next = normalize(f, value[f])
    if (
      item
        ? next !== normalize(f, original[f])
        : next !== null && !(f === 'pricing_model' && next === 'fixed' && !value.amount)
    ) {
      changes[f] = next
    }
  }
  const changedCount = Object.keys(changes).length
  const canSend = item ? changedCount > 0 || message.trim() !== '' : value.concept.trim() !== ''

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSend) return
    setError(null)
    setBusy(true)
    const before: Changes = {}
    if (item) for (const f of requestFields) before[f] = normalize(f, original[f])
    const err = await createRequest({
      weddingId,
      kind: item ? 'item_update' : 'item_new',
      itemId: item?.id,
      changes,
      before: item ? before : undefined,
      message,
    })
    setBusy(false)
    if (err) return setError(err)
    onSent()
    onClose()
  }

  const amountLabel =
    value.pricing_model === 'per_guest'
      ? 'Precio por invitado'
      : value.pricing_model === 'open'
        ? 'Estimado'
        : 'Monto total'

  return (
    <form onSubmit={submit} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        <p className="form-note">
          {item
            ? `Cambia lo que necesites. ${plannerName ?? 'Su planner'} verá el antes y el después; si lo aprueba, se aplica solo.`
            : `Describe lo que quieren agregar. Si ${plannerName ?? 'su planner'} lo aprueba, aparece en sus servicios.`}
        </p>
        <div className="form-grid">
          <label className="span-2">
            Concepto
            <input
              value={value.concept}
              onChange={(e) => set({ concept: e.target.value })}
              placeholder="Mesa de dulces, iluminación..."
              required={!item}
            />
          </label>
          <label>
            Proveedor
            <input value={value.vendor} onChange={(e) => set({ vendor: e.target.value })} placeholder="Opcional" />
          </label>
          <label>
            Categoría
            <input value={value.category} onChange={(e) => set({ category: e.target.value })} placeholder="Opcional" />
          </label>
          <label>
            Modelo de precio
            <select value={value.pricing_model} onChange={(e) => set({ pricing_model: e.target.value })}>
              {pricingOptions.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {amountLabel}
            <input
              type="number"
              min="0"
              step="0.01"
              value={value.amount}
              onChange={(e) => set({ amount: e.target.value })}
              placeholder={item ? undefined : 'Si ya lo cotizaron'}
            />
          </label>
          {value.pricing_model !== 'open' && (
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
          )}
          <label className="span-2">
            Mensaje
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                item ? 'Explica el cambio: p. ej. al final seremos 180 invitados' : 'Detalles, ideas o referencias'
              }
            />
          </label>
        </div>
        {item && (
          <p className="form-note">
            {changedCount > 0
              ? `${changedCount} ${changedCount === 1 ? 'campo cambia' : 'campos cambian'}.`
              : 'Sin cambios en los campos: puedes mandar solo un mensaje.'}
          </p>
        )}
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onClose}>
          Cancelar
        </button>
        <button type="submit" disabled={busy || !canSend}>
          {busy ? 'Enviando...' : 'Enviar solicitud'}
        </button>
      </footer>
    </form>
  )
}

// La pareja pide quitar un servicio del planner (se arrepintieron, ya no les alcanza...)
export function DeleteRequestDialog({
  item,
  total,
  paid,
  currency,
  weddingId,
  plannerName,
  onClose,
  onSent,
}: {
  item: BudgetItem | null
  total: number
  paid: number
  currency: string
  weddingId: string
  plannerName: string | null
  onClose: () => void
  onSent: () => void
}) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const who = plannerName ?? 'su planner'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!item) return
    setError(null)
    setBusy(true)
    const err = await createRequest({
      weddingId,
      kind: 'item_delete',
      itemId: item.id,
      changes: {},
      before: { concept: item.concept, total, paid },
      message,
    })
    setBusy(false)
    if (err) return setError(err)
    setMessage('')
    onSent()
    onClose()
  }

  return (
    <Modal open={item !== null} onClose={onClose} title="Pedir que lo quiten" subtitle={item?.concept}>
      <form onSubmit={submit} className="modal-form">
        <div className="modal-body">
          {error && <p className="error">{error}</p>}
          <p className="form-note">
            Este servicio lo administra {who}. Si lo aprueba, se quita de su lista
            {paid > 0 ? ' junto con sus pagos registrados' : ''}.
          </p>
          {paid > 0 && (
            <p className="form-note warning-note">
              Ya llevan {formatMoney(paid, currency)} pagados. Pregunten a {who} qué pasa con ese dinero antes de
              quitarlo.
            </p>
          )}
          <label>
            Motivo
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Opcional: p. ej. al final no lo vamos a contratar"
              data-autofocus
            />
          </label>
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="danger" disabled={busy}>
            {busy ? 'Enviando...' : 'Enviar solicitud'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
