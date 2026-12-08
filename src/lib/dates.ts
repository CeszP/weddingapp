// Fecha límite de liquidación: event_date - settle_days_before_event (YYYY-MM-DD, sin zona horaria)
export function liquidationDate(settleDays: number | null, eventDate: string | null) {
  if (!settleDays || !eventDate) return ''
  const d = new Date(`${eventDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - settleDays)
  return d.toISOString().slice(0, 10)
}

export function formatLongDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function formatDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}

// Hoy en hora local como YYYY-MM-DD
export function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function daysUntil(d: string) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((new Date(`${d}T00:00:00`).getTime() - today.getTime()) / 86_400_000)
}
