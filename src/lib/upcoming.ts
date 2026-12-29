// Vencimientos pendientes de una boda. Lo usan la pantalla de Vencimientos y el tablero
// ("Próximo pago"), así que ambos siempre cuentan lo mismo.
import { supabase } from './supabase'
import { liquidationDate } from './dates'

export type PayerType = 'couple' | 'third_party'

export type UpcomingRow = {
  key: string
  itemId: string
  paymentId: string | null // null = liquidación calculada (aún no registrada)
  concept: string
  amount: number
  due: string
  payerType: PayerType
  payerName: string | null
  honeymoon: boolean // pago del viaje (sale junto con los de la boda, con su etiqueta)
  owner: string | null // quién administra el gasto (solo ese lado puede registrar sus pagos)
  fromPlanner: boolean // servicio que agregó el planner (con planner, la pareja sube comprobante)
}

// Dónde se ve el gasto de un vencimiento: Gastos o Luna de miel
export function itemLink(weddingId: string, row: UpcomingRow) {
  return `/weddings/${weddingId}/${row.honeymoon ? 'luna-de-miel' : 'gastos'}?gasto=${row.itemId}`
}

export const SOON_DAYS = 30

export function daysLabel(days: number) {
  if (days < 0) return `Vencido hace ${-days} ${-days === 1 ? 'día' : 'días'}`
  if (days === 0) return 'Vence hoy'
  if (days === 1) return 'Vence mañana'
  return `En ${days} días`
}

export function urgency(days: number) {
  if (days < 0) return 'overdue'
  if (days <= SOON_DAYS) return 'soon'
  return 'ok'
}

export function dateParts(d: string) {
  const date = new Date(`${d}T00:00:00`)
  return {
    day: date.getDate(),
    month: date.toLocaleDateString('es-MX', { month: 'short' }).replace('.', ''),
    year: date.getFullYear(),
  }
}

export async function loadUpcoming(wedding: {
  id: string
  event_date: string | null
  honeymoon_start: string | null
}): Promise<{ rows: UpcomingRow[]; error: string | null }> {
  const [itemsRes, totalsRes, paymentsRes] = await Promise.all([
    supabase
      .from('budget_items')
      .select('id, concept, covered_by, settle_days_before_event, scope, owner, from_planner')
      .eq('wedding_id', wedding.id),
    supabase
      .from('item_totals')
      .select('id, couple_share, covered, paid_by_couple, paid_by_third_party')
      .eq('wedding_id', wedding.id),
    supabase.from('payments').select('*').eq('wedding_id', wedding.id).is('paid_on', null),
  ])
  const err = itemsRes.error ?? totalsRes.error ?? paymentsRes.error
  if (err) return { rows: [], error: err.message }
  return {
    rows: computeUpcoming(wedding, itemsRes.data ?? [], totalsRes.data ?? [], paymentsRes.data ?? []),
    error: null,
  }
}

export type UpcomingItem = {
  id: string
  concept: string
  covered_by: string | null
  settle_days_before_event: number | null
  scope: string
  owner?: string
  from_planner?: boolean
}
export type UpcomingTotals = {
  id: string | null
  couple_share: number | null
  covered: number | null
  paid_by_couple: number | null
  paid_by_third_party: number | null
}
export type UpcomingPayment = {
  id: string
  item_id: string
  amount: number
  due_date: string | null
  payer_type: string
  paid_by: string | null
}

/** Vencimientos a partir de los gastos, sus totales y sus pagos pendientes (sin consultar nada) */
export function computeUpcoming(
  wedding: { event_date: string | null; honeymoon_start: string | null },
  items: UpcomingItem[],
  totalsRows: UpcomingTotals[],
  pending: UpcomingPayment[],
): UpcomingRow[] {
  const totals = new Map(totalsRows.map((t) => [t.id, t]))
  const itemById = new Map(items.map((i) => [i.id, i]))

  // 1) Pagos agendados explícitamente (sin pagar, con fecha)
  const rows: UpcomingRow[] = pending
    .filter((p) => p.due_date)
    .map((p) => ({
      key: p.id,
      itemId: p.item_id,
      paymentId: p.id,
      concept: itemById.get(p.item_id)?.concept ?? '',
      amount: p.amount,
      due: p.due_date!,
      payerType: p.payer_type === 'third_party' ? 'third_party' : 'couple',
      payerName: p.paid_by,
      honeymoon: itemById.get(p.item_id)?.scope === 'honeymoon',
      owner: itemById.get(p.item_id)?.owner ?? null,
      fromPlanner: itemById.get(p.item_id)?.from_planner ?? false,
    }))

  // 2) Liquidación calculada por "liquidar N días antes" (de la boda o del viaje), separada en pareja / tercero
  for (const item of items) {
    const honeymoon = item.scope === 'honeymoon'
    const due = liquidationDate(item.settle_days_before_event, honeymoon ? wedding.honeymoon_start : wedding.event_date)
    if (!due) continue
    // Lo ya agendado (pendiente) se descuenta; la liquidación es lo que quede
    const itemPending = pending.filter((p) => p.item_id === item.id)
    const t = totals.get(item.id)
    const scheduled = (type: PayerType) =>
      itemPending.filter((p) => p.payer_type === type).reduce((sum, p) => sum + p.amount, 0)

    const coupleLeft = (t?.couple_share ?? 0) - (t?.paid_by_couple ?? 0) - scheduled('couple')
    const thirdLeft = (t?.covered ?? 0) - (t?.paid_by_third_party ?? 0) - scheduled('third_party')

    const base = {
      itemId: item.id,
      paymentId: null,
      concept: item.concept,
      due,
      honeymoon,
      owner: item.owner ?? null,
      fromPlanner: item.from_planner ?? false,
    }
    if (coupleLeft > 0)
      rows.push({ ...base, key: `liq-c-${item.id}`, amount: coupleLeft, payerType: 'couple', payerName: null })
    if (thirdLeft > 0)
      rows.push({
        ...base,
        key: `liq-t-${item.id}`,
        amount: thirdLeft,
        payerType: 'third_party',
        payerName: item.covered_by,
      })
  }

  rows.sort((a, b) => a.due.localeCompare(b.due))
  return rows
}
