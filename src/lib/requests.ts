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
export type Changes = Partial<Record<RequestField, string | number | null>>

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

/** Renglones "campo: antes → después" de una solicitud */
export function changeRows(r: Pick<Row, 'changes' | 'before'>) {
  const changes = asObject(r.changes)
  const before = asObject(r.before)
  const pricing = changes.pricing_model ?? before.pricing_model
  return requestFields
    .filter((f) => f in changes)
    .map((f) => ({ field: f, label: fieldLabel(f, pricing), before: before[f], after: changes[f] }))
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
  kind: 'item_update' | 'item_new'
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
