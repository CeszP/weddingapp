import { supabase } from './supabase'
import type { Database } from './database.types'

export type GuestGroup = Database['public']['Tables']['guest_groups']['Row']
export type Guest = Database['public']['Tables']['guests']['Row']
export type GroupWithGuests = GuestGroup & { guests: Guest[] }

// Familias de la boda con sus personas, en orden
export async function fetchGroups(weddingId: string) {
  const { data, error } = await supabase
    .from('guest_groups')
    .select('*, guests(*)')
    .eq('wedding_id', weddingId)
    .order('name')
    .order('position', { referencedTable: 'guests' })
  return { groups: (data ?? []) as GroupWithGuests[], error: error?.message ?? null }
}

export type GroupStatus = 'unsent' | 'waiting' | 'attending' | 'declined'

export function groupStatus(g: GuestGroup): GroupStatus {
  if (g.rsvp_status === 'attending') return 'attending'
  if (g.rsvp_status === 'declined') return 'declined'
  return g.sent_at ? 'waiting' : 'unsent'
}

export function statusLabel(g: GuestGroup) {
  switch (groupStatus(g)) {
    case 'attending':
      return `Van ${g.attending_count} de ${g.passes}`
    case 'declined':
      return 'No asistirán'
    case 'waiting':
      return 'Sin respuesta'
    default:
      return 'Sin enviar'
  }
}

export const statusBadge: Record<GroupStatus, string> = {
  unsent: 'badge-neutral',
  waiting: 'badge-pending',
  attending: 'badge-paid',
  declined: 'badge-overdue',
}

export function invitationUrl(token: string) {
  return `${window.location.origin}/i/${token}`
}

// wa.me necesita el número con lada de país y solo dígitos. 10 dígitos = número de México.
export function whatsappNumber(phone: string | null) {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (!digits) return ''
  return digits.length === 10 ? `52${digits}` : digits
}

export function whatsappLink(group: GuestGroup) {
  const text =
    `¡Hola, ${group.name}! Con mucho cariño les compartimos la invitación a nuestra boda. ` +
    `Ahí pueden confirmar su asistencia: ${invitationUrl(group.token)}\n\n` +
    `Este link es solo para ustedes; por favor no lo reenvíen para que su confirmación nos llegue bien.`
  return `https://wa.me/${whatsappNumber(group.phone)}?text=${encodeURIComponent(text)}`
}

// Historial de respuestas de una familia (lo escribe la base al confirmar)
export type RsvpPerson = { name: string; attending: boolean | null; dish: string | null; notes: string | null }
export type RsvpSnapshot = {
  status: 'pending' | 'attending' | 'declined'
  attending_count: number
  message: string | null
  people: RsvpPerson[]
}
export type RsvpEntry = { id: string; created_at: string; snapshot: RsvpSnapshot }

export async function fetchRsvpHistory(groupId: string) {
  const { data, error } = await supabase
    .from('rsvp_history')
    .select('id, created_at, snapshot')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false })
  return { entries: (data ?? []) as unknown as RsvpEntry[], error: error?.message ?? null }
}

export const rsvpSummary = (s: RsvpSnapshot) => (s.status === 'declined' ? 'No van' : `Van ${s.attending_count}`)

// Qué cambió de una respuesta a la siguiente, en frases cortas
export function rsvpChanges(prev: RsvpSnapshot, next: RsvpSnapshot): string[] {
  const out: string[] = []
  const before = new Map(prev.people.map((p) => [p.name, p]))
  const after = new Map(next.people.map((p) => [p.name, p]))
  if (prev.status !== next.status || prev.attending_count !== next.attending_count) {
    out.push(`${rsvpSummary(prev)} → ${rsvpSummary(next)}`)
  }
  for (const [name, p] of after) {
    const old = before.get(name)
    if (p.attending && !old?.attending) out.push(`Ahora va ${name}`)
    else if (!p.attending && old?.attending) out.push(`Ya no va ${name}`)
    else if (p.attending && old && (old.dish ?? '') !== (p.dish ?? ''))
      out.push(`${name}: platillo ${old.dish ?? 'sin elegir'} → ${p.dish ?? 'sin elegir'}`)
    if (p.attending && old?.attending && (old.notes ?? '') !== (p.notes ?? '')) out.push(`${name}: cambió sus alergias`)
  }
  for (const [name, old] of before) if (old.attending && !after.has(name)) out.push(`Ya no va ${name}`)
  if ((prev.message ?? '') !== (next.message ?? '')) out.push(next.message ? 'Cambió su mensaje' : 'Quitó su mensaje')
  return out
}
