// Documentos de los gastos: contratos (con todas sus versiones), cotizaciones, recibos y
// comprobantes de pago. Se guardan en un bucket privado; se abren con links temporales.
import { supabase } from './supabase'
import { compressImage } from './invitation'
import type { Database } from './database.types'

export type Attachment = Database['public']['Tables']['attachments']['Row']
export type AttachmentKind = 'contract' | 'quote' | 'receipt' | 'other'

export const DOCS_BUCKET = 'documents'
const MAX_BYTES = 10 * 1024 * 1024

export const kindLabels: Record<AttachmentKind, string> = {
  contract: 'Contrato',
  quote: 'Cotización',
  receipt: 'Recibo o ticket',
  other: 'Otro',
}

export const ACCEPT = 'image/*,application/pdf'

// Fotos: se reducen (2000 px, WebP) para que se lean bien sin ocupar tanto. PDF: tal cual.
async function prepare(file: File): Promise<{ blob: Blob; mime: string; ext: string }> {
  if (file.type === 'application/pdf') return { blob: file, mime: file.type, ext: 'pdf' }
  if (file.type.startsWith('image/')) {
    try {
      return { blob: await compressImage(file, 2000, 0.85), mime: 'image/webp', ext: 'webp' }
    } catch {
      throw new Error('No pudimos leer esa imagen. Prueba con una foto JPG o PNG, o con un PDF.')
    }
  }
  throw new Error('Solo se pueden subir fotos o PDF.')
}

export async function uploadDocument(
  file: File,
  opts: { weddingId: string; itemId: string; kind: AttachmentKind; paymentId?: string | null; note?: string | null },
) {
  const { blob, mime, ext } = await prepare(file)
  if (blob.size > MAX_BYTES) throw new Error('El archivo pesa más de 10 MB.')
  const path = `${opts.weddingId}/${opts.itemId}/${crypto.randomUUID()}.${ext}`
  const upload = await supabase.storage.from(DOCS_BUCKET).upload(path, blob, { contentType: mime })
  if (upload.error) throw new Error(upload.error.message)
  const { error } = await supabase.from('attachments').insert({
    wedding_id: opts.weddingId,
    item_id: opts.itemId,
    payment_id: opts.paymentId ?? null,
    kind: opts.kind,
    name: file.name,
    note: opts.note?.trim() || null,
    path,
    size: blob.size,
    mime,
  })
  if (error) {
    await supabase.storage.from(DOCS_BUCKET).remove([path])
    throw new Error(error.message)
  }
}

// Abre el archivo dentro de la app (visor en ventana), sin salir del sitio. El visor vive en el
// layout de la boda y escucha este evento; pide su propio link temporal.
export const VIEW_DOC_EVENT = 'lazo:view-document'

export async function openDocument(a: Attachment): Promise<string | null> {
  window.dispatchEvent(new CustomEvent<Attachment>(VIEW_DOC_EVENT, { detail: a }))
  return null
}

/** Link temporal (5 minutos) para ver o descargar el archivo */
export async function documentUrl(a: Attachment, download = false) {
  const { data, error } = await supabase.storage
    .from(DOCS_BUCKET)
    .createSignedUrl(a.path, 300, download ? { download: a.name } : undefined)
  return error || !data ? null : data.signedUrl
}

// Borra los archivos y sus registros
export async function deleteDocuments(list: Attachment[]) {
  if (!list.length) return null
  const files = await supabase.storage.from(DOCS_BUCKET).remove(list.map((a) => a.path))
  if (files.error) return files.error.message
  const { error } = await supabase
    .from('attachments')
    .delete()
    .in(
      'id',
      list.map((a) => a.id),
    )
  return error?.message ?? null
}

// Antes de borrar un gasto: sus archivos (la base borra los registros sola, pero no los archivos)
export async function deleteItemDocuments(itemId: string) {
  const { data, error } = await supabase.from('attachments').select('*').eq('item_id', itemId)
  if (error) return error.message
  return deleteDocuments(data ?? [])
}

export function documentMeta(a: Attachment) {
  const size = a.size
    ? a.size > 1024 * 1024
      ? `${(a.size / 1024 / 1024).toFixed(1)} MB`
      : `${Math.ceil(a.size / 1024)} KB`
    : null
  const date = new Date(a.created_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
  return [date, size].filter(Boolean).join(' · ')
}

// Comprobante de un abono avisado al planner: va en documents/<boda>/abonos/ (aún no tiene gasto)
export type AbonoReceipt = { receipt_path: string; receipt_name: string; receipt_mime: string }

export async function uploadAbonoReceipt(file: File, weddingId: string): Promise<AbonoReceipt> {
  const { blob, mime, ext } = await prepare(file)
  if (blob.size > MAX_BYTES) throw new Error('El archivo pesa más de 10 MB.')
  const path = `${weddingId}/abonos/${crypto.randomUUID()}.${ext}`
  const upload = await supabase.storage.from(DOCS_BUCKET).upload(path, blob, { contentType: mime })
  if (upload.error) throw new Error(upload.error.message)
  return { receipt_path: path, receipt_name: file.name, receipt_mime: mime }
}

export async function removeAbonoReceipt(path: string) {
  await supabase.storage.from(DOCS_BUCKET).remove([path])
}

/** Para abrir un comprobante de abono en el visor, que trabaja con adjuntos */
export function abonoAttachment(
  r: { [K in keyof AbonoReceipt]?: string | null } | null | undefined,
): Attachment | null {
  if (!r?.receipt_path) return null
  return {
    id: r.receipt_path,
    path: r.receipt_path,
    name: r.receipt_name || 'Comprobante',
    mime: r.receipt_mime || '',
    kind: 'receipt',
  } as Attachment
}
