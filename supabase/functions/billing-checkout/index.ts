// Crea la página de pago de Stripe.
// { kind: 'wedding_premium', weddingId, returnPath } → pago único de una pareja
// { kind: 'planner_subscription', returnPath }       → suscripción mensual de un planner
import {
  admin,
  billingReady,
  cors,
  currentUser,
  customerFor,
  json,
  PLANNER_PRICE,
  PREMIUM_PRICE,
  returnUrl,
  stripe,
} from '../_shared/billing.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405)
  if (!billingReady) return json(req, { error: 'billing_unavailable' }, 503)

  const user = await currentUser(req)
  if (!user) return json(req, { error: 'not_authenticated' }, 401)

  let body: { kind?: string; weddingId?: string; returnPath?: string }
  try {
    body = await req.json()
  } catch {
    return json(req, { error: 'bad_request' }, 400)
  }
  const back = returnUrl(req, body.returnPath)
  const sep = back.includes('?') ? '&' : '?'

  try {
    if (body.kind === 'wedding_premium') {
      const weddingId = body.weddingId ?? ''
      const [{ data: member }, { data: wedding }, { data: premium }] = await Promise.all([
        admin.from('wedding_members').select('role').eq('wedding_id', weddingId).eq('user_id', user.id).maybeSingle(),
        admin.from('weddings').select('name').eq('id', weddingId).maybeSingle(),
        admin.rpc('is_premium', { w: weddingId }),
      ])
      if (!member || !wedding) return json(req, { error: 'not_allowed' }, 403)
      if (premium) return json(req, { error: 'already_premium' }, 409)

      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer: await customerFor(user),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'mxn',
              unit_amount: PREMIUM_PRICE,
              product_data: {
                name: `Lazo Premium · ${wedding.name}`,
                description: 'Pago único para esta boda: plantillas de invitación premium y lo que se agregue después.',
              },
            },
          },
        ],
        metadata: { kind: 'wedding_premium', wedding_id: weddingId, user_id: user.id },
        payment_intent_data: { metadata: { kind: 'wedding_premium', wedding_id: weddingId, user_id: user.id } },
        success_url: `${back}${sep}pago=ok`,
        cancel_url: `${back}${sep}pago=cancelado`,
        locale: 'es-419',
      })
      return json(req, { url: session.url })
    }

    if (body.kind === 'planner_subscription') {
      const [{ data: profile }, { data: subscribed }] = await Promise.all([
        admin.from('planner_profiles').select('business_name').eq('user_id', user.id).maybeSingle(),
        admin.rpc('has_active_subscription', { u: user.id }),
      ])
      if (!profile) return json(req, { error: 'planner_profile_required' }, 403)
      if (subscribed) return json(req, { error: 'already_subscribed' }, 409)

      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: await customerFor(user),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'mxn',
              unit_amount: PLANNER_PRICE,
              recurring: { interval: 'month' },
              product_data: { name: 'Lazo para planners' },
            },
          },
        ],
        metadata: { kind: 'planner_subscription', user_id: user.id },
        subscription_data: { metadata: { kind: 'planner_subscription', user_id: user.id } },
        success_url: `${back}${sep}pago=ok`,
        cancel_url: `${back}${sep}pago=cancelado`,
        locale: 'es-419',
      })
      return json(req, { url: session.url })
    }

    return json(req, { error: 'bad_request' }, 400)
  } catch (err) {
    console.error('billing-checkout', err)
    return json(req, { error: 'stripe_error' }, 502)
  }
})
