// Piezas comunes de las funciones de cobro. Corren en Supabase Edge Functions (Deno).
// Secretos (los pone el dueño con `supabase secrets set`): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
// Opcionales: APP_ORIGINS (orígenes permitidos para volver de Stripe), PREMIUM_PRICE_CENTS, PLANNER_PRICE_CENTS.
import Stripe from 'npm:stripe@18'
import { createClient } from 'npm:@supabase/supabase-js@2'
import type { User } from 'npm:@supabase/supabase-js@2'

// Sin llave, Stripe truena al arrancar: así la función contesta "no disponible" en vez de caerse
const secretKey = Deno.env.get('STRIPE_SECRET_KEY') ?? ''
export const billingReady = secretKey !== ''
export const stripe = new Stripe(secretKey || 'sk_not_configured', {
  httpClient: Stripe.createFetchHttpClient(),
})

// Acceso total a la base: solo para lo que el servidor ya validó
export const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

// Precios en centavos de MXN, IVA incluido
export const PREMIUM_PRICE = Number(Deno.env.get('PREMIUM_PRICE_CENTS') ?? 49900)
export const PLANNER_PRICE = Number(Deno.env.get('PLANNER_PRICE_CENTS') ?? 39900)

const allowedOrigins = (Deno.env.get('APP_ORIGINS') ?? 'https://weddingapp-kohl.vercel.app,http://localhost:5173')
  .split(',')
  .map((o) => o.trim())

export const cors = (req: Request) => ({
  'Access-Control-Allow-Origin': allowedOrigins.includes(req.headers.get('origin') ?? '')
    ? req.headers.get('origin')!
    : allowedOrigins[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

export function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), 'Content-Type': 'application/json' },
  })
}

/** A dónde regresar después de Stripe: solo a la app (nunca a un sitio ajeno) */
export function returnUrl(req: Request, path: unknown) {
  const origin = req.headers.get('origin') ?? ''
  const base = allowedOrigins.includes(origin) ? origin : allowedOrigins[0]
  const safePath = typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : '/weddings'
  return `${base}${safePath}`
}

/** Quién llama, según su sesión de Supabase */
export async function currentUser(req: Request): Promise<User | null> {
  const token = req.headers.get('authorization')?.replace(/^Bearer /i, '')
  if (!token) return null
  const { data } = await admin.auth.getUser(token)
  return data.user ?? null
}

/** El cliente de Stripe de una persona; se crea la primera vez */
export async function customerFor(user: User): Promise<string> {
  const { data } = await admin
    .from('billing_customers')
    .select('stripe_customer_id')
    .eq('user_id', user.id)
    .maybeSingle()
  if (data) return data.stripe_customer_id
  const customer = await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } })
  const { error } = await admin.from('billing_customers').insert({ user_id: user.id, stripe_customer_id: customer.id })
  if (error) {
    // Dos pestañas a la vez: se queda el que ganó
    const { data: again } = await admin
      .from('billing_customers')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .single()
    if (again) return again.stripe_customer_id
    throw error
  }
  return customer.id
}
