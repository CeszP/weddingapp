import { daysUntil, todayISO } from './dates'
import type { Database } from './database.types'

export type Lock = Database['public']['Tables']['wedding_locks']['Row']
export type Area = 'guests' | 'menu' | 'tables'

export const areas: Area[] = ['guests', 'menu', 'tables']

export const areaLabels: Record<Area, string> = {
  guests: 'Invitados',
  menu: 'Banquete',
  tables: 'Mesas',
}

// Qué se congela en cada cierre y cuántos días antes de la boda se sugiere
export const areaInfo: Record<Area, { what: string; suggestedDays: number }> = {
  guests: { what: 'familias, pases y nombres', suggestedDays: 30 },
  menu: { what: 'platillos y alergias de cada invitado', suggestedDays: 15 },
  tables: { what: 'mesas y quién se sienta dónde', suggestedDays: 7 },
}

export type LockState = { date: string | null; locked: boolean; daysLeft: number | null }

/** Cierre de un área. Solo aplica en bodas con planner. */
export function lockState(locks: Lock[], area: Area, hasPlanner: boolean): LockState {
  const date = hasPlanner ? (locks.find((l) => l.area === area)?.lock_date ?? null) : null
  if (!date) return { date: null, locked: false, daysLeft: null }
  return { date, locked: date <= todayISO(), daysLeft: daysUntil(date) }
}

/** Fecha sugerida: N días antes de la boda */
export function suggestedDate(eventDate: string | null, days: number) {
  if (!eventDate) return ''
  const d = new Date(`${eventDate}T00:00:00`)
  d.setDate(d.getDate() - days)
  return d.toISOString().slice(0, 10)
}

/** Error del servidor al tocar algo cerrado, en palabras */
export function lockErrorMessage(message: string) {
  const m = message.match(/area_locked:(\w+)/)
  if (!m) return message
  const label = areaLabels[m[1] as Area] ?? 'Esta sección'
  return `${label} ya cerró: el cambio se pide desde Solicitudes.`
}
