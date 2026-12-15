// Avisos de Stripe. Es lo único que da por pagado algo: la página de éxito no cuenta.
// Eventos que hay que activar en Stripe:
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   customer.subscription.created, customer.subscription.updated, customer.subscription.deleted
import Stripe from 'npm:stripe@18'
import { admin, stripe } from '../_shared/billing.ts'

const cryptoProvider = Stripe.createSubtleCryptoProvider()

Deno.serve(async (req) => {
  const signature = req.headers.get('stripe-signature')
  if (!signature) return new Response('missing signature', { status: 400 })

  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(
      await req.text(),
      signature,
      Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '',
      undefined,
      cryptoProvider,
    )
  } catch (err) {
    console.error('firma inválida', err)
    return new Response('invalid signature', { status: 400 })
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session
        if (session.metadata?.kind === 'wedding_premium') {
          // Con OXXO la sesión se completa sin pagar: se activa cuando llega async_payment_succeeded
          if (session.payment_status !== 'paid') break
          const { error } = await admin.from('wedding_purchases').upsert(
            {
              wedding_id: session.metadata.wedding_id,
              purchased_by: session.metadata.user_id,
              stripe_session_id: session.id,
              amount: (session.amount_total ?? 0) / 100,
              currency: session.currency ?? 'mxn',
            },
            { onConflict: 'wedding_id', ignoreDuplicates: true },
          )
          if (isGone(error)) console.warn('compra de una boda que ya no existe', session.id)
          else if (error) throw error
        }
        if (session.mode === 'subscription' && session.subscription) {
          const sub = await stripe.subscriptions.retrieve(session.subscription as string)
          await saveSubscription(sub)
        }
        break
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await saveSubscription(event.data.object as Stripe.Subscription)
        break
    }
  } catch (err) {
    // 500: Stripe reintenta el aviso más tarde
    console.error('webhook', event.type, err)
    return new Response('error', { status: 500 })
  }
  return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } })
})

async function saveSubscription(sub: Stripe.Subscription) {
  let userId = sub.metadata?.user_id
  if (!userId) {
    const { data } = await admin
      .from('billing_customers')
      .select('user_id')
      .eq('stripe_customer_id', sub.customer as string)
      .maybeSingle()
    userId = data?.user_id
  }
  // Sin usuario no hay a quién guardarle nada; reintentar no lo arregla
  if (!userId) {
    console.warn('suscripción sin usuario', sub.id)
    return
  }

  // Un aviso atrasado de una suscripción vieja no debe pisar una nueva que sí está activa
  const live = ['active', 'trialing', 'past_due']
  const { data: current } = await admin
    .from('planner_subscriptions')
    .select('stripe_subscription_id, status')
    .eq('user_id', userId)
    .maybeSingle()
  if (
    current &&
    current.stripe_subscription_id !== sub.id &&
    live.includes(current.status) &&
    !live.includes(sub.status)
  ) {
    return
  }

  // En versiones recientes de la API el fin del periodo vive en cada concepto de la suscripción
  const periodEnd =
    (sub.items?.data?.[0] as { current_period_end?: number } | undefined)?.current_period_end ??
    (sub as unknown as { current_period_end?: number }).current_period_end
  const { error } = await admin.from('planner_subscriptions').upsert(
    {
      user_id: userId,
      stripe_subscription_id: sub.id,
      status: sub.status,
      current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: sub.cancel_at_period_end,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  )
  if (isGone(error)) console.warn('suscripción de una cuenta que ya no existe', sub.id)
  else if (error) throw error
}

// La cuenta o la boda se borró: el aviso se da por recibido para que Stripe no lo reintente por días
function isGone(error: { code?: string } | null) {
  return error?.code === '23503'
}
