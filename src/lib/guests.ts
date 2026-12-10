import type { Database } from './database.types'

export type GuestGroup = Database['public']['Tables']['guest_groups']['Row']
export type Guest = Database['public']['Tables']['guests']['Row']
export type GroupWithGuests = GuestGroup & { guests: Guest[] }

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
    `Ahí pueden confirmar su asistencia: ${invitationUrl(group.token)}`
  return `https://wa.me/${whatsappNumber(group.phone)}?text=${encodeURIComponent(text)}`
}
