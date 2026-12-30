// Mis bodas: el resumen de todas las bodas que organiza un planner, con sus cobros y pendientes.
// Se lee todo de una vez (una consulta por tabla para todas las bodas) y se agrupa aquí.
import { supabase } from './supabase'
import { daysUntil } from './dates'
import { areas, lockState } from './locks'
import type { Area, Lock } from './locks'
import { computeUpcoming } from './upcoming'
import type { UpcomingRow } from './upcoming'

export type PortfolioInput = {
  id: string
  name: string
  event_date: string | null
  guest_estimate: number | null
  currency: string
}

export type PortfolioWedding = PortfolioInput & {
  coupleJoined: boolean
  services: number
  contracted: number
  collected: number
  pending: number
  overdue: number
  cost: number | null
  requests: number
  passes: number
  confirmed: number
  waiting: number
  nextLock: { area: Area; date: string; daysLeft: number } | null
  locked: Area[]
  /** Hora de la ceremonia (o de la recepción), si la pareja ya la puso en la invitación */
  time: string | null
  /** Otras bodas suyas el mismo día (por si comparten equipo o salón) */
  sameDay: { id: string; name: string; time: string | null }[]
}

export type Collection = UpcomingRow & { weddingId: string; weddingName: string; currency: string; days: number }

export async function loadPortfolio(
  weddings: PortfolioInput[],
): Promise<{ weddings: PortfolioWedding[]; collections: Collection[]; error: string | null }> {
  const ids = weddings.map((w) => w.id)
  if (ids.length === 0) return { weddings: [], collections: [], error: null }

  const [items, totals, payments, costs, requests, groups, members, locks, details] = await Promise.all([
    supabase
      .from('budget_items')
      .select('id, wedding_id, concept, covered_by, settle_days_before_event, scope, owner, pricing_model, min_guests')
      .in('wedding_id', ids)
      .eq('owner', 'planner'),
    supabase
      .from('item_totals')
      .select('id, wedding_id, total, paid, couple_share, covered, paid_by_couple, paid_by_third_party')
      .in('wedding_id', ids),
    supabase
      .from('payments')
      .select('id, wedding_id, item_id, amount, due_date, payer_type, paid_by')
      .in('wedding_id', ids)
      .is('paid_on', null),
    supabase.from('planner_item_costs').select('item_id, internal_cost').in('wedding_id', ids),
    supabase.from('change_requests').select('wedding_id').in('wedding_id', ids).eq('status', 'pending'),
    supabase.from('guest_groups').select('wedding_id, passes, attending_count, rsvp_status').in('wedding_id', ids),
    supabase.from('wedding_members').select('wedding_id').in('wedding_id', ids).eq('role', 'couple'),
    supabase.from('wedding_locks').select('*').in('wedding_id', ids),
    supabase.from('invitation_details').select('wedding_id, ceremony_time, reception_time').in('wedding_id', ids),
  ])
  const err = [items, totals, payments, costs, requests, groups, members, locks, details].find((r) => r.error)?.error
  if (err) return { weddings: [], collections: [], error: err.message }

  const by = <T extends { wedding_id: string | null }>(rows: T[] | null) => {
    const map = new Map<string, T[]>()
    for (const r of rows ?? []) {
      if (!r.wedding_id) continue
      map.set(r.wedding_id, [...(map.get(r.wedding_id) ?? []), r])
    }
    return map
  }
  // Solo los servicios del planner (lo que él cobra); la luna de miel nunca es suya
  const itemsBy = by((items.data ?? []).filter((i) => i.scope !== 'honeymoon'))
  const totalsBy = by(totals.data)
  const paymentsBy = by(payments.data)
  const groupsBy = by(groups.data)
  const locksBy = by(locks.data as Lock[] | null)
  const costById = new Map((costs.data ?? []).map((c) => [c.item_id, c.internal_cost]))
  const requestCount = new Map<string, number>()
  for (const r of requests.data ?? []) requestCount.set(r.wedding_id, (requestCount.get(r.wedding_id) ?? 0) + 1)
  const joined = new Set((members.data ?? []).map((m) => m.wedding_id))
  const timeBy = new Map(
    (details.data ?? []).map((d) => [d.wedding_id, (d.ceremony_time ?? d.reception_time)?.slice(0, 5) ?? null]),
  )

  const collections: Collection[] = []
  const result = weddings.map((w): PortfolioWedding => {
    const own = itemsBy.get(w.id) ?? []
    const ownIds = new Set(own.map((i) => i.id))
    const rows = (totalsBy.get(w.id) ?? []).filter((t) => t.id && ownIds.has(t.id))

    let cost: number | null = null
    for (const i of own) {
      const unit = costById.get(i.id)
      if (unit == null) continue
      cost = (cost ?? 0) + (i.pricing_model === 'per_guest' ? unit * (w.guest_estimate ?? 0) : unit)
    }

    const upcoming = computeUpcoming(
      { event_date: w.event_date, honeymoon_start: null },
      own,
      rows,
      (paymentsBy.get(w.id) ?? []).filter((p) => ownIds.has(p.item_id)),
    )
    let overdue = 0
    for (const u of upcoming) {
      const days = daysUntil(u.due)
      if (days < 0) overdue += u.amount
      collections.push({ ...u, weddingId: w.id, weddingName: w.name, currency: w.currency, days })
    }

    const guests = (groupsBy.get(w.id) ?? []).reduce(
      (acc, g) => {
        acc.passes += g.passes
        if (g.rsvp_status === 'pending') acc.waiting += g.passes
        else acc.confirmed += g.attending_count
        return acc
      },
      { passes: 0, confirmed: 0, waiting: 0 },
    )

    const wLocks = locksBy.get(w.id) ?? []
    const states = areas.map((a) => ({ area: a, ...lockState(wLocks, a, true) }))
    const next = states.filter((s) => s.date && !s.locked).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0]

    return {
      ...w,
      coupleJoined: joined.has(w.id),
      services: own.length,
      contracted: rows.reduce((s, r) => s + (r.total ?? 0), 0),
      collected: rows.reduce((s, r) => s + (r.paid ?? 0), 0),
      pending: rows.reduce((s, r) => s + Math.max((r.total ?? 0) - (r.paid ?? 0), 0), 0),
      overdue,
      cost,
      requests: requestCount.get(w.id) ?? 0,
      ...guests,
      nextLock: next ? { area: next.area, date: next.date!, daysLeft: next.daysLeft ?? 0 } : null,
      locked: states.filter((s) => s.locked).map((s) => s.area),
      time: timeBy.get(w.id) ?? null,
      sameDay: [],
    }
  })
  for (const w of result) {
    if (!w.event_date) continue
    w.sameDay = result
      .filter((o) => o.id !== w.id && o.event_date === w.event_date)
      .map((o) => ({ id: o.id, name: o.name, time: o.time }))
  }

  collections.sort((a, b) => a.due.localeCompare(b.due))
  return { weddings: result, collections, error: null }
}
