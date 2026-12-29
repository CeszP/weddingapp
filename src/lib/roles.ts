import { supabase } from './supabase'
import type { Database } from './database.types'
import type { Lock } from './locks'

type WeddingRow = Database['public']['Tables']['weddings']['Row']
type PrivateRow = Database['public']['Tables']['wedding_private']['Row']
type PrivateFields = Omit<PrivateRow, 'wedding_id'>

// La boda como la ve la app: datos compartidos + los privados de la pareja (presupuesto y luna
// de miel). El planner no puede leer los privados: para él vienen vacíos.
export type Wedding = Omit<WeddingRow, keyof PrivateFields> & PrivateFields

export type Role = 'couple' | 'planner'

export type Access = {
  role: Role
  /** Quien organiza: el planner si la boda tiene uno; si no, la pareja */
  canManage: boolean
  /** Nombre del negocio del planner de la boda, si tiene */
  plannerName: string | null
  /** Plantillas premium y lo que venga: la pareja pagó, o la boda la organiza un planner */
  premium: boolean
  /** Bodas con planner: si la pareja ya entró con su link */
  coupleJoined: boolean
}

const noPrivate: PrivateFields = {
  total_budget: null,
  share_budget: false,
  honeymoon_destination: null,
  honeymoon_start: null,
  honeymoon_end: null,
  honeymoon_budget: null,
}

export async function loadWedding(
  weddingId: string,
  userId: string,
): Promise<{ error: string; noAccess?: boolean } | { wedding: Wedding; access: Access; locks: Lock[] }> {
  const [weddingRes, memberRes, privateRes, locksRes, purchaseRes] = await Promise.all([
    supabase.from('weddings').select('*').eq('id', weddingId).maybeSingle(),
    supabase.from('wedding_members').select('role').eq('wedding_id', weddingId).eq('user_id', userId).maybeSingle(),
    supabase.from('wedding_private').select('*').eq('wedding_id', weddingId).maybeSingle(),
    supabase.from('wedding_locks').select('*').eq('wedding_id', weddingId),
    supabase.from('wedding_purchases').select('wedding_id').eq('wedding_id', weddingId).maybeSingle(),
  ])
  const error = weddingRes.error ?? memberRes.error ?? privateRes.error ?? locksRes.error
  if (error) return { error: error.message }
  const w = weddingRes.data
  // Ya no existe o les quitaron el acceso (p. ej. la pareja quitó al planner)
  if (!w || !memberRes.data) return { error: 'Ya no tienes acceso a esta boda.', noAccess: true }

  let plannerName: string | null = null
  if (w.planner_id) {
    const { data } = await supabase
      .from('planner_profiles')
      .select('business_name')
      .eq('user_id', w.planner_id)
      .maybeSingle()
    plannerName = data?.business_name ?? null
  }

  const role: Role = memberRes.data.role === 'planner' ? 'planner' : 'couple'
  // El planner necesita saber si la pareja ya se unió; para la pareja, ya está
  const coupleJoined = role === 'couple' || !!(await supabase.rpc('has_couple', { w: weddingId })).data
  const { wedding_id: _id, ...priv } = privateRes.data ?? { wedding_id: weddingId, ...noPrivate }
  return {
    wedding: { ...w, ...priv },
    access: {
      role,
      canManage: w.planner_id ? role === 'planner' : role === 'couple',
      plannerName,
      premium: !!w.planner_id || !!purchaseRes.data,
      coupleJoined,
    },
    locks: locksRes.data ?? [],
  }
}

/** Perfil de negocio del usuario, si es wedding planner */
export async function loadPlannerProfile(userId: string) {
  const { data, error } = await supabase
    .from('planner_profiles')
    .select('business_name')
    .eq('user_id', userId)
    .maybeSingle()
  return { profile: data, error: error?.message ?? null }
}

export async function createPlannerProfile(businessName: string) {
  const { error } = await supabase.from('planner_profiles').insert({ business_name: businessName.trim() })
  return error?.message ?? null
}
