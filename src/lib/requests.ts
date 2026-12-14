import { supabase } from './supabase'
import { formatMoney } from './money'
import type { Database, Json } from './database.types'

type Row = Database['public']['Tables']['change_requests']['Row']
export type ChangeRequest = Row & { item: { concept: string } | null }
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

// Campos de un servicio que la pareja puede pedir cambiar
export const requestFields = [
  'concept',
  'vendor',
  'category',
  'pricing_model',
  'amount',
  'settle_days_before_event',
] as const
export type RequestField = (typeof requestFields)[number]
export type Changes = Record<string, string | number | null>
export type RequestKind = 'item_update' | 'item_new' | 'area_note' | 'menu_choice'

export const statusLabels: Record<RequestStatus, string> = {
  pending: 'Pendiente',
  approved: 'Aprobada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
}

const pricingNames: Record<string, string> = { fixed: 'Monto fijo', per_guest: 'Por invitado', open: 'Acumulativo' }

export function fieldLabel(field: RequestField, pricingModel?: unknown) {
  switch (field) {
    case 'concept':
      return 'Concepto'
    case 'vendor':
      return 'Proveedor'
    case 'category':
      return 'Categoría'
    case 'pricing_model':
      return 'Modelo de precio'
    case 'amount':
      return pricingModel === 'per_guest' ? 'Precio por invitado' : pricingModel === 'open' ? 'Estimado' : 'Monto'
    case 'settle_days_before_event':
      return 'Liquidar'
  }
}

export function formatField(field: RequestField, value: unknown, currency: string) {
  if (value === null || value === undefined || value === '') return '—'
  if (field === 'amount') return formatMoney(Number(value), currency)
  if (field === 'pricing_model') return pricingNames[String(value)] ?? String(value)
  if (field === 'settle_days_before_event') return `${value} días antes`
  return String(value)
}

const asObject = (j: Json | null): Record<string, unknown> =>
  j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : {}

export const changesOf = (r: Pick<Row, 'changes'>) => asObject(r.changes)

export type DiffRow = { key: string; label: string; before: string | null; after: string }

/** Renglones "campo: antes → después" de una solicitud, ya con formato */
export function changeRows(r: Pick<Row, 'kind' | 'changes' | 'before'>, currency: string): DiffRow[] {
  const changes = asObject(r.changes)
  const before = asObject(r.before)
  const text = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))
  if (r.kind === 'menu_choice') {
    const rows: DiffRow[] = [
      { key: 'menu', label: 'Platillo', before: text(before.menu_name), after: text(changes.menu_name) },
    ]
    if ('dietary_notes' in changes && changes.dietary_notes !== before.dietary_notes) {
      rows.push({
        key: 'diet',
        label: 'Alergias',
        before: text(before.dietary_notes),
        after: text(changes.dietary_notes),
      })
    }
    return rows
  }
  if (r.kind === 'area_note') return []
  const pricing = changes.pricing_model ?? before.pricing_model
  return requestFields
    .filter((f) => f in changes && !(r.kind === 'item_new' && f === 'concept'))
    .map((f) => ({
      key: f,
      label: fieldLabel(f, pricing),
      before: r.kind === 'item_update' ? formatField(f, before[f], currency) : null,
      after: formatField(f, changes[f], currency),
    }))
}

export async function fetchRequests(weddingId: string) {
  const { data, error } = await supabase
    .from('change_requests')
    .select('*, item:budget_items(concept)')
    .eq('wedding_id', weddingId)
    .order('created_at', { ascending: false })
  return { requests: (data ?? []) as ChangeRequest[], error: error?.message ?? null }
}

export async function createRequest(input: {
  weddingId: string
  kind: RequestKind
  itemId?: string
  changes: Changes
  before?: Changes
  message: string
}) {
  const { error } = await supabase.from('change_requests').insert({
    wedding_id: input.weddingId,
    kind: input.kind,
    item_id: input.itemId ?? null,
    changes: input.changes,
    before: input.before ?? null,
    message: input.message.trim() || null,
  })
  return error?.message ?? null
}

export async function resolveRequest(id: string, approve: boolean, response: string) {
  const { error } = await supabase.rpc('resolve_change_request', {
    p_id: id,
    p_approve: approve,
    p_response: response.trim() || undefined,
  })
  return error ? requestErrorMessage(error.message) : null
}

export async function cancelRequest(id: string) {
  const { error } = await supabase.rpc('cancel_change_request', { p_id: id })
  return error ? requestErrorMessage(error.message) : null
}

function requestErrorMessage(message: string) {
  if (message.includes('request_not_pending')) return 'Esta solicitud ya se resolvió.'
  if (message.includes('item_not_found')) return 'El servicio ya no existe.'
  if (message.includes('not_allowed')) return 'Solo el planner puede resolver solicitudes.'
  return message
}
