// Borrar una boda completa. La base borra en cascada sus datos, pero los archivos de Storage (fotos del día,
// documentos y portada) no: se borran aquí primero, con acceso total, y después la boda.
// Puede borrarla quien la base deja (política w_del): la pareja, o el planner si aún no hay pareja.
import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

const allowedOrigins = (Deno.env.get('APP_ORIGINS') ?? 'https://weddingapp-kohl.vercel.app,http://localhost:5173')
  .split(',')
  .map((o) => o.trim())

const cors = (req: Request) => ({
  'Access-Control-Allow-Origin': allowedOrigins.includes(req.headers.get('origin') ?? '')
    ? req.headers.get('origin')!
    : allowedOrigins[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } })

// Todos los archivos bajo una carpeta (con subcarpetas, p. ej. documentos/<gasto>/archivo)
async function listAll(bucket: string, folder: string): Promise<string[]> {
  const out: string[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000, offset })
    if (error) throw error
    for (const f of data ?? []) {
      if (f.id) out.push(`${folder}/${f.name}`)
      else out.push(...(await listAll(bucket, `${folder}/${f.name}`)))
    }
    if (!data || data.length < 1000) return out
  }
}

async function removeAll(bucket: string, paths: string[]) {
  const unique = [...new Set(paths)]
  for (let i = 0; i < unique.length; i += 100) {
    const { error } = await admin.storage.from(bucket).remove(unique.slice(i, i + 100))
    if (error) throw error
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405)

  const token = req.headers.get('authorization')?.replace(/^Bearer /i, '')
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  const user = auth.user
  if (!user) return json(req, { error: 'not_authenticated' }, 401)

  const { weddingId } = await req.json().catch(() => ({}))
  if (typeof weddingId !== 'string') return json(req, { error: 'bad_request' }, 400)

  // Mismo permiso que la base: pareja, o planner de una boda que aún no tiene pareja
  const { data: members } = await admin.from('wedding_members').select('user_id, role').eq('wedding_id', weddingId)
  const me = (members ?? []).find((m) => m.user_id === user.id)
  const hasCouple = (members ?? []).some((m) => m.role === 'couple')
  if (!me || !(me.role === 'couple' || (me.role === 'planner' && !hasCouple))) {
    return json(req, { error: 'not_allowed' }, 403)
  }

  try {
    const { data: wedding } = await admin.from('weddings').select('day_token').eq('id', weddingId).single()
    const { data: photos } = await admin.from('wedding_photos').select('path').eq('wedding_id', weddingId)
    const { data: docs } = await admin.from('attachments').select('path').eq('wedding_id', weddingId)

    await removeAll('wedding-photos', [
      ...(photos ?? []).map((p) => p.path),
      ...(wedding?.day_token ? await listAll('wedding-photos', wedding.day_token) : []),
    ])
    await removeAll('documents', [...(docs ?? []).map((d) => d.path), ...(await listAll('documents', weddingId))])
    await removeAll('invitation-covers', await listAll('invitation-covers', weddingId))

    const { error } = await admin.from('weddings').delete().eq('id', weddingId)
    if (error) throw error
    return json(req, { ok: true })
  } catch (err) {
    console.error('delete-wedding', weddingId, err)
    return json(req, { error: 'delete_failed' }, 500)
  }
})
