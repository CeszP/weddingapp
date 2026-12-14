import { useState } from 'react'
import { CreditCard, Sparkles } from 'lucide-react'
import { formatDate } from '../lib/dates'
import { openBillingPortal, plannerPriceLabel, subscribePlanner } from '../lib/billing'
import type { PlannerQuota, Subscription } from '../lib/billing'

// Plan del planner en Mis bodas: gratis (con su boda incluida) o suscripción, y el botón que toca
export default function PlannerPlan({
  quota,
  subscription,
}: {
  quota: PlannerQuota
  subscription: Subscription | null
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<string | null>) {
    setError(null)
    setBusy(true)
    const err = await action()
    setBusy(false)
    if (err) setError(err)
  }

  const subscribe = () => run(() => subscribePlanner('/weddings'))
  const manage = () => run(() => openBillingPortal('/weddings'))
  const status = subscription?.status

  let text: string
  let action: 'subscribe' | 'manage'
  if (quota.subscribed && status === 'past_due') {
    text = 'Tu último pago no pasó. Actualiza tu tarjeta para no perder tu suscripción.'
    action = 'manage'
  } else if (quota.subscribed) {
    const end = subscription?.current_period_end ? formatDate(subscription.current_period_end.slice(0, 10)) : null
    text = subscription?.cancel_at_period_end
      ? `Suscripción activa hasta el ${end}; no se renovará.`
      : `Suscripción activa${end ? ` · se renueva el ${end}` : ''}. Bodas ilimitadas.`
    action = 'manage'
  } else {
    const used = Math.min(quota.client_weddings, quota.free_weddings)
    text =
      used >= quota.free_weddings
        ? `Plan gratis · ya usas tu boda incluida. Suscríbete (${plannerPriceLabel}) para organizar más.`
        : `Plan gratis · incluye ${quota.free_weddings} boda de cliente. Con la suscripción (${plannerPriceLabel}) organizas todas las que quieras.`
    action = 'subscribe'
  }

  return (
    <div className={`plan-bar ${quota.subscribed ? 'subscribed' : ''} ${status === 'past_due' ? 'warning' : ''}`}>
      {quota.subscribed ? <CreditCard size={16} aria-hidden /> : <Sparkles size={16} aria-hidden />}
      <span>{text}</span>
      {action === 'subscribe' ? (
        <button type="button" className="btn-sm" onClick={subscribe} disabled={busy}>
          {busy ? 'Abriendo...' : 'Suscribirme'}
        </button>
      ) : (
        <button type="button" className="secondary btn-sm" onClick={manage} disabled={busy}>
          {busy ? 'Abriendo...' : 'Administrar'}
        </button>
      )}
      {error && <p className="error plan-error">{error}</p>}
    </div>
  )
}
