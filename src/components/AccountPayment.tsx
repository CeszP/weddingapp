import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import { supabase } from '../lib/supabase'
import { formatDate, todayISO } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { createRequest } from '../lib/requests'
import { removeAbonoReceipt, uploadAbonoReceipt } from '../lib/documents'
import { FilePicker } from './Documents'

// Una cuenta: los gastos de un mismo proveedor, o todos los de quien registra (p. ej. todo lo del planner).
// request: servicios del planner vistos por la pareja; el abono se le avisa y él lo confirma.
export type Account = { key: string; label: string; itemIds: string[]; remaining: number; request?: boolean }

type Part = { item_id: string; concept: string; due: string | null; amount: number }
type Plan = { total_due: number; allocation: Part[] }

function errorMessage(message: string, max: string) {
  if (message.includes('exceeds_balance')) return `El abono es mayor a lo que falta en esta cuenta (${max}).`
  if (message.includes('invalid_amount')) return 'Escribe un monto mayor a cero.'
  return 'No pudimos registrar el abono. Intenta de nuevo.'
}

// Abono sin concepto: se reparte solo entre los gastos de la cuenta, primero lo que vence antes
export default function AccountPaymentDialog(props: {
  open: boolean
  weddingId: string
  currency: string
  accounts: Account[]
  plannerName: string | null
  onClose: () => void
  /** requested: se mandó al planner para que lo confirme (no se registró todavía) */
  onSaved: (requested: boolean) => void
}) {
  const { open, weddingId, currency, accounts, plannerName, onClose, onSaved } = props
  const who = plannerName ?? 'su planner'
  const money = (n: number) => formatMoney(n, currency)
  const [accountKey, setAccountKey] = useState('')
  const [amount, setAmount] = useState('')
  const [paidOn, setPaidOn] = useState(todayISO())
  const [method, setMethod] = useState('')
  const [plan, setPlan] = useState<Plan | null>(null)
  // Abono avisado al planner: el comprobante es obligatorio para que lo pueda confirmar
  const [receipt, setReceipt] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setAccountKey(accounts[0]?.key ?? '')
    setAmount('')
    setPaidOn(todayISO())
    setMethod('')
    setPlan(null)
    setReceipt(null)
    setError(null)
    // Solo al abrir: si la lista de cuentas cambia mientras está abierto, no se reinicia lo escrito
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const account = accounts.find((a) => a.key === accountKey)
  const value = Number(amount)
  // Con planner, un abono mayor a lo que falta se puede avisar: lo que sobre queda en el fondo sin asignar
  const over = !!account && value > account.remaining + 0.005
  const tooMuch = over && !account?.request

  // Vista previa del reparto (la calcula la base, igual que al registrar); espera a que dejen de escribir
  useEffect(() => {
    if (!open || !account || account.request || !(value > 0) || over) {
      setPlan(null)
      return
    }
    let cancelled = false
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('plan_account_payment', {
        p_wedding: weddingId,
        p_items: account.itemIds,
        p_amount: value,
      })
      if (!cancelled && data) setPlan(data as unknown as Plan)
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [open, account, value, over, weddingId])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!account) return
    setError(null)
    setBusy(true)
    if (account.request) {
      if (!receipt) {
        setBusy(false)
        return setError(`Sube el comprobante del abono para que ${who} lo pueda confirmar.`)
      }
      let file
      try {
        file = await uploadAbonoReceipt(receipt, weddingId)
      } catch (err) {
        setBusy(false)
        return setError(err instanceof Error ? err.message : 'No pudimos subir el comprobante.')
      }
      const err = await createRequest({
        weddingId,
        kind: 'account_payment',
        changes: {
          amount: value,
          paid_on: paidOn || todayISO(),
          method: method.trim() || null,
          items: account.itemIds,
          label: account.label,
          ...file,
        },
        message: '',
      })
      setBusy(false)
      if (err) {
        await removeAbonoReceipt(file.receipt_path)
        return setError('No pudimos mandar el abono. Intenta de nuevo.')
      }
      onSaved(true)
      return onClose()
    }
    const { error } = await supabase.rpc('apply_account_payment', {
      p_wedding: weddingId,
      p_items: account.itemIds,
      p_amount: value,
      p_paid_on: paidOn || todayISO(),
      p_method: method.trim() || undefined,
    })
    setBusy(false)
    if (error) return setError(errorMessage(error.message, money(account.remaining)))
    onSaved(false)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Abonar a cuenta"
      subtitle={
        account?.request ? `Lo confirma ${who} con tu comprobante` : 'Se reparte solo, primero lo que vence antes'
      }
    >
      <form onSubmit={submit} className="modal-form">
        <div className="modal-body">
          {error && <p className="error">{error}</p>}
          <label>
            Cuenta
            <select value={accountKey} onChange={(e) => setAccountKey(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label} · faltan {money(a.remaining)}
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid">
            <label>
              Monto del abono
              <input
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                data-autofocus
              />
            </label>
            <label>
              Fecha en que se pagó
              <input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} required />
            </label>
            <label className="span-2">
              Método
              <input
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                placeholder="Opcional: transferencia, efectivo..."
              />
            </label>
          </div>

          {account?.request && (
            <>
              <div className="receipt-field">
                <span className="field-label">Comprobante (obligatorio)</span>
                <FilePicker file={receipt} onChange={setReceipt} label="Subir comprobante" />
              </div>
              <p className="form-note">
                Estos servicios los administra {who}: le avisamos del abono y, cuando lo confirme con el comprobante,
                queda registrado. {who.charAt(0).toUpperCase() + who.slice(1)} lo reparte entre sus servicios o lo deja
                en un fondo para usarlo después.
              </p>
              {over && (
                <p className="form-note">
                  Es más de lo que falta ({money(account.remaining)}): lo que sobre queda en el fondo sin asignar.
                </p>
              )}
            </>
          )}
          {tooMuch && account && (
            <p className="form-note warning-note">
              Es más de lo que falta en esta cuenta ({money(account.remaining)}).
            </p>
          )}
          {plan && plan.allocation.length > 0 && (
            <div className="account-plan">
              <p className="account-plan-title">Así se reparte</p>
              <ul>
                {plan.allocation.map((p) => (
                  <li key={p.item_id}>
                    <span>
                      <strong>{p.concept}</strong>
                      {p.due && <small>vence {formatDate(p.due)}</small>}
                    </span>
                    <span className="account-plan-amount">{money(p.amount)}</span>
                  </li>
                ))}
              </ul>
              {account && (
                <p className="field-hint">
                  {value >= account.remaining - 0.005
                    ? 'Con este abono la cuenta queda liquidada.'
                    : `Después de este abono faltarán ${money(account.remaining - value)}.`}
                </p>
              )}
            </div>
          )}
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy || !account || !(value > 0) || tooMuch || (!!account?.request && !receipt)}
          >
            {busy
              ? account?.request
                ? 'Enviando...'
                : 'Registrando...'
              : account?.request
                ? `Avisar a ${who}`
                : 'Registrar abono'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
