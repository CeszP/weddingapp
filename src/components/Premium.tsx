import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CircleCheck, Clock, Sparkles } from 'lucide-react'
import Modal from './Modal'
import { buyPremium, premiumPriceLabel } from '../lib/billing'

// Qué desbloquea el pago único de una boda
export function PremiumDialog(props: { open: boolean; weddingId: string; returnPath: string; onClose: () => void }) {
  const { open, weddingId, returnPath, onClose } = props
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pay() {
    setError(null)
    setBusy(true)
    const err = await buyPremium(weddingId, returnPath)
    // Si todo sale bien el navegador ya se fue a Stripe
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <Modal open={open} onClose={onClose} title="Lazo Premium" subtitle="Un solo pago por su boda, sin suscripción">
      <div className="modal-form">
        <div className="modal-body">
          <ul className="premium-perks">
            <li>
              <Sparkles size={16} aria-hidden /> Todas las plantillas de invitación y la personalización completa: color
              propio, más letras, foto completa, sobre animado y galería
            </li>
            <li>
              <Sparkles size={16} aria-hidden /> Lo que agreguemos para el día de la boda, como las fotos de sus
              invitados
            </li>
            <li>
              <CircleCheck size={16} aria-hidden /> Todo lo demás sigue igual y gratis: gastos, invitados, mesas y
              confirmaciones
            </li>
          </ul>
          <p className="premium-price">
            <strong>{premiumPriceLabel}</strong> pago único · IVA incluido
          </p>
          <p className="field-hint">Pagas con tarjeta en la página segura de Stripe y regresas aquí.</p>
          {error && <p className="error">{error}</p>}
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={onClose}>
            Ahora no
          </button>
          <button type="button" onClick={pay} disabled={busy}>
            {busy ? 'Abriendo...' : `Pagar ${premiumPriceLabel}`}
          </button>
        </footer>
      </div>
    </Modal>
  )
}

/**
 * Al volver de Stripe (?pago=ok) el pago puede tardar unos segundos en registrarse (llega por webhook):
 * se vuelve a leer hasta que aparezca. `active` es lo que se está esperando (premium o suscripción).
 */
export function usePaymentReturn(active: boolean, reload: () => void) {
  const [params, setParams] = useSearchParams()
  const result = params.get('pago')
  const [slow, setSlow] = useState(false)
  // reload cambia en cada render: se usa siempre la última sin reiniciar la espera
  const reloadRef = useRef(reload)
  useEffect(() => {
    reloadRef.current = reload
  })

  useEffect(() => {
    if (result !== 'ok' || active) return
    let tries = 0
    const timer = setInterval(() => {
      tries++
      reloadRef.current()
      if (tries >= 12) {
        setSlow(true)
        clearInterval(timer)
      }
    }, 2500)
    return () => clearInterval(timer)
  }, [result, active])

  const dismiss = () => {
    params.delete('pago')
    setParams(params, { replace: true })
  }

  if (result === 'cancelado') return { state: 'cancelled' as const, dismiss }
  if (result === 'ok')
    return { state: active ? ('done' as const) : slow ? ('slow' as const) : ('waiting' as const), dismiss }
  return { state: null, dismiss }
}

export function PaymentBanner({
  state,
  done,
  onDismiss,
}: {
  state: string | null
  /** Frase completa al confirmarse ("Premium ya está activo."): así concuerda el género */
  done: string
  onDismiss: () => void
}) {
  if (!state) return null
  if (state === 'done')
    return (
      <p className="info payment-banner">
        <CircleCheck size={16} aria-hidden /> ¡Listo! {done}{' '}
        <button type="button" className="link" onClick={onDismiss}>
          Cerrar
        </button>
      </p>
    )
  if (state === 'cancelled')
    return (
      <p className="payment-banner muted-banner">
        No se hizo ningún cargo.{' '}
        <button type="button" className="link" onClick={onDismiss}>
          Cerrar
        </button>
      </p>
    )
  return (
    <p className="payment-banner muted-banner">
      <Clock size={16} aria-hidden />{' '}
      {state === 'waiting'
        ? 'Confirmando tu pago...'
        : 'Tu pago aún no se confirma. Si pagaste en efectivo puede tardar hasta un día hábil; te avisamos aquí al entrar.'}
    </p>
  )
}
