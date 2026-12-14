// Portal de Stripe: el planner cambia su tarjeta, ve sus facturas o cancela su suscripción
import { admin, billingReady, cors, currentUser, json, returnUrl, stripe } from '../_shared/billing.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405)
  if (!billingReady) return json(req, { error: 'billing_unavailable' }, 503)

  const user = await currentUser(req)
  if (!user) return json(req, { error: 'not_authenticated' }, 401)
  const body = await req.json().catch(() => ({}))

  const { data } = await admin
    .from('billing_customers')
    .select('stripe_customer_id')
    .eq('user_id', user.id)
    .maybeSingle()
  if (!data) return json(req, { error: 'no_customer' }, 404)

  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: data.stripe_customer_id,
      return_url: returnUrl(req, body.returnPath),
      locale: 'es-419',
    })
    return json(req, { url: session.url })
  } catch (err) {
    console.error('billing-portal', err)
    return json(req, { error: 'stripe_error' }, 502)
  }
})
