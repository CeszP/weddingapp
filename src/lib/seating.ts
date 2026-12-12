import { supabase } from './supabase'
import type { Database } from './database.types'
import type { Guest, GroupWithGuests } from './guests'

export type SeatingTable = Database['public']['Tables']['seating_tables']['Row']

// Un lugar en el salón: una persona con nombre, o un acompañante sin nombre (guest = null).
// Los acompañantes sin nombre se sientan donde está su familia.
export type Seat = { guest: Guest | null; tableId: string | null; going: boolean }

// Quién ocupa lugar: si no han respondido, todos sus pases; si confirmaron, solo quienes van.
// Si no van, sus lugares aparecen como "no van" (por si ya estaban sentados).
export function seatsOf(g: GroupWithGuests): Seat[] {
  const declined = g.rsvp_status === 'declined'
  const attending = g.rsvp_status === 'attending'
  const named: Seat[] = g.guests.map((p) => ({
    guest: p,
    tableId: p.table_id,
    going: declined ? false : attending ? p.attending === true : true,
  }))
  const namedGoing = named.filter((s) => s.going).length
  const unnamed = attending
    ? Math.max(g.attending_count - namedGoing, 0)
    : Math.max(g.passes - g.guests.length, 0)
  const free: Seat[] = Array.from({ length: unnamed }, () => ({ guest: null, tableId: g.table_id, going: !declined }))
  return [...named, ...free]
}

export type FamilyAtTable = { group: GroupWithGuests; going: Seat[]; notGoing: Seat[] }
export type TablePlan = { table: SeatingTable; families: FamilyAtTable[]; used: number }
export type Unseated = { group: GroupWithGuests; count: number; seatedElsewhere: number }

export type Plan = {
  tables: TablePlan[]
  unseated: Unseated[]
  needed: number // lugares que hay que acomodar
  seated: number // de esos, cuántos ya tienen mesa
  capacity: number
  // Personas que ya no van pero siguen en una mesa
  stale: { count: number; guestIds: string[]; groupIds: string[] }
}

export function buildPlan(tables: SeatingTable[], groups: GroupWithGuests[]): Plan {
  const byTable = new Map<string, Map<string, FamilyAtTable>>()
  const unseated: Unseated[] = []
  const stale = { count: 0, guestIds: [] as string[], groupIds: [] as string[] }
  let needed = 0
  let seated = 0

  for (const g of groups) {
    let free = 0
    let placed = 0
    for (const s of seatsOf(g)) {
      if (s.going) needed++
      if (!s.tableId) {
        if (s.going) free++
        continue
      }
      if (s.going) {
        placed++
        seated++
      } else {
        stale.count++
        if (s.guest) stale.guestIds.push(s.guest.id)
      }
      let families = byTable.get(s.tableId)
      if (!families) byTable.set(s.tableId, (families = new Map()))
      let entry = families.get(g.id)
      if (!entry) families.set(g.id, (entry = { group: g, going: [], notGoing: [] }))
      ;(s.going ? entry.going : entry.notGoing).push(s)
    }
    if (g.rsvp_status === 'declined' && g.table_id) stale.groupIds.push(g.id)
    if (free > 0) unseated.push({ group: g, count: free, seatedElsewhere: placed })
  }

  // Sin mesa: agrupados por categoría para sentar juntos a los de un mismo grupo
  unseated.sort(
    (a, b) =>
      (a.group.category ?? '￿').localeCompare(b.group.category ?? '￿') ||
      a.group.name.localeCompare(b.group.name),
  )

  const plans = tables.map((table) => {
    const families = [...(byTable.get(table.id)?.values() ?? [])]
    return { table, families, used: families.reduce((n, f) => n + f.going.length, 0) }
  })

  return {
    tables: plans,
    unseated,
    needed,
    seated,
    capacity: tables.reduce((n, t) => n + t.seats, 0),
    stale,
  }
}

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

type Result = PromiseLike<{ error: { message: string } | null }>

async function run(ops: Result[]) {
  const results = await Promise.all(ops)
  return results.find((r) => r.error)?.error?.message ?? null
}

// Mesa de cada persona de una familia; groupTable es donde van sus acompañantes sin nombre
export function saveFamilySeats(groupId: string, byGuest: Record<string, string | null>, groupTable: string | null) {
  const targets = new Map<string | null, string[]>()
  for (const [id, table] of Object.entries(byGuest)) targets.set(table, [...(targets.get(table) ?? []), id])
  const ops: Result[] = [supabase.from('guest_groups').update({ table_id: groupTable }).eq('id', groupId)]
  for (const [table, ids] of targets) ops.push(supabase.from('guests').update({ table_id: table }).in('id', ids))
  return run(ops)
}

// Sienta en una mesa a quienes de esas familias aún no tienen lugar
export function seatFamiliesAt(tableId: string, families: GroupWithGuests[]) {
  const guestIds = families.flatMap((g) =>
    seatsOf(g)
      .filter((s) => s.going && !s.tableId && s.guest)
      .map((s) => s.guest!.id),
  )
  const groupIds = families.filter((g) => !g.table_id).map((g) => g.id)
  const ops: Result[] = []
  if (guestIds.length) ops.push(supabase.from('guests').update({ table_id: tableId }).in('id', guestIds))
  if (groupIds.length) ops.push(supabase.from('guest_groups').update({ table_id: tableId }).in('id', groupIds))
  return run(ops)
}

// Libera los lugares de quienes avisaron que ya no van
export function releaseStale(stale: Plan['stale']) {
  const ops: Result[] = []
  if (stale.guestIds.length) ops.push(supabase.from('guests').update({ table_id: null }).in('id', stale.guestIds))
  if (stale.groupIds.length) ops.push(supabase.from('guest_groups').update({ table_id: null }).in('id', stale.groupIds))
  return run(ops)
}

// "Mesa 1", "Mesa 2"... continúa después del número más alto que ya exista
export function nextTableNumber(tables: SeatingTable[]) {
  const numbers = tables.map((t) => Number(/^Mesa (\d+)$/i.exec(t.name.trim())?.[1] ?? 0))
  return Math.max(0, ...numbers) + 1
}

// Etiqueta de una mesa en un selector: cuántos lugares le quedan sin contar a esta familia
export function tableOption(plan: TablePlan, excludeGroupId?: string) {
  const own = plan.families.find((f) => f.group.id === excludeGroupId)?.going.length ?? 0
  const free = plan.table.seats - (plan.used - own)
  const state = free > 0 ? plural(free, 'libre', 'libres') : free === 0 ? 'llena' : `${-free} de más`
  return { free, label: `${plan.table.name} · ${state}` }
}
