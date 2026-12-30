import { supabase } from './supabase'
import type { Database } from './database.types'

export type InvitationDetails = Database['public']['Tables']['invitation_details']['Row']
export type Gift = { label: string; url: string }
export type ItineraryItem = { time: string; label: string }

export const COVERS_BUCKET = 'invitation-covers'

export function coverUrl(path: string | null) {
  return path ? supabase.storage.from(COVERS_BUCKET).getPublicUrl(path).data.publicUrl : null
}

export function asGifts(value: unknown): Gift[] {
  return Array.isArray(value) ? (value as Gift[]) : []
}

export function asPaths(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

export const MAX_GALLERY = 12

export function asItinerary(value: unknown): ItineraryItem[] {
  return Array.isArray(value) ? (value as ItineraryItem[]) : []
}

// "17:00:00" → "5:00 p. m."
export function formatTime(t: string | null) {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
}

// Fecha con día de la semana: "sábado, 16 de octubre de 2027"
export function formatFullDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// Link al mapa: el que pusieron, o una búsqueda en Google Maps con el lugar y la dirección
export function mapLink(name: string | null, address: string | null, url: string | null) {
  if (url) return url
  const query = [name, address].filter(Boolean).join(', ')
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null
}

// Reduce la foto en el navegador antes de subirla (máx. 1600 px, WebP): carga rápido por WhatsApp
// y no llena el almacenamiento gratuito.
export async function compressImage(file: File, maxSize = 1600, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo procesar la imagen'))), 'image/webp', quality),
  )
}
