// Cobro: la página de pago y el portal los hospeda Stripe; aquí solo pedimos el link y vamos.
// Lo que se pagó lo registra el servidor cuando Stripe avisa (webhook), nunca el navegador.
import { supabase } from './supabase'
import { formatMoney } from './money'

export const PREMIUM_PRICE = 499
export const PLANNER_PRICE = 399
export const FREE_CLIENT_WEDDINGS = 1

export const premiumPriceLabel = formatMoney(PREMIUM_PRICE, 'MXN')
export const plannerPriceLabel = `${formatMoney(PLANNER_PRICE, 'MXN')} al mes`

export type PlannerQuota = { client_weddings: number; free_weddings: number; subscribed: boolean; can_add: boolean }
export type Subscription = {
  status: string
  current_period_end: string | null
  cancel_at_period_end: boolean
}

const messages: Record<string, string> = {
  not_authenticated: 'Tu sesión expiró. Vuelve a entrar.',
  not_allowed: 'No tienes acceso a esta boda.',
  already_premium: 'Esta boda ya tiene Premium.',
  already_subscribed: 'Ya tienes una suscripción activa.',
  planner_profile_required: 'Primero crea tu cuenta de planner.',
  no_customer: 'Aún no tienes pagos registrados.',
  billing_unavailable: 'Los pagos todavía no están disponibles. Intenta más tarde.',
}

async function go(fn: string, body: Record<string, unknown>, newTab = false): Promise<string | null> {
  // La pestaña nueva se abre ya (aún dentro del clic) para que el navegador no la bloquee; el link llega después
  const tab = newTab ? window.open('', '_blank') : null
  const { data, error } = await supabase.functions.invoke(fn, { body })
  if (error || !data?.url) tab?.close()
  if (error) {
    // Si la función respondió, su cuerpo trae el código; si falló la red, no hay respuesta que leer
    const context = (error as { context?: unknown }).context
    const code =
      context instanceof Response
        ? await context
            .json()
            .then((b: { error?: string }) => b.error)
            .catch(() => undefined)
        : undefined
    return (code && messages[code]) ?? 'No pudimos abrir la página de pago. Intenta de nuevo.'
  }
  if (!data?.url) return 'No pudimos abrir la página de pago. Intenta de nuevo.'
  if (tab) tab.location.href = data.url
  else window.location.assign(data.url)
  return null
}

/** Pago único de la pareja para desbloquear Premium en su boda */
export function buyPremium(weddingId: string, returnPath: string) {
  return go('billing-checkout', { kind: 'wedding_premium', weddingId, returnPath })
}

/** Suscripción mensual del planner */
export function subscribePlanner(returnPath: string) {
  return go('billing-checkout', { kind: 'planner_subscription', returnPath })
}

/** Portal de Stripe: tarjeta, facturas, cancelar */
export function openBillingPortal(returnPath: string) {
  return go('billing-portal', { returnPath }, true)
}

export async function loadPlannerQuota(): Promise<PlannerQuota | null> {
  const { data } = await supabase.rpc('planner_quota')
  return (data as PlannerQuota | null) ?? null
}

export async function loadSubscription(userId: string): Promise<Subscription | null> {
  const { data } = await supabase
    .from('planner_subscriptions')
    .select('status, current_period_end, cancel_at_period_end')
    .eq('user_id', userId)
    .maybeSingle()
  return data
}

export function billingErrorMessage(message: string) {
  if (message.includes('premium_required'))
    return `Esa opción de la invitación es Premium (${premiumPriceLabel}, pago único).`
  if (message.includes('subscription_required'))
    return `Tu plan gratis incluye ${FREE_CLIENT_WEDDINGS} boda de cliente. Suscríbete (${plannerPriceLabel}) para agregar más.`
  if (message.includes('past_event_date')) return 'La fecha de la boda no puede ser anterior a hoy.'
  return message
}
