// Día de la boda: link del QR, fotos de los invitados (sin cuenta) y galería
import { supabase } from './supabase'

export const PHOTOS_BUCKET = 'wedding-photos'

export type DayPhoto = {
  id: string
  path: string
  guest_name: string
  width: number | null
  height: number | null
  created_at: string
  mine?: boolean
  /** La misión del juego de espías que cumple esta foto */
  mission?: string | null
}

export type DayInfo = { name: string; event_date: string | null; open: boolean; spy?: boolean }

// Juego de espías: la misión secreta del invitado, sus puntos y el top 5
export type SpyMission = { id: string; text: string; points: number }
export type SpyState =
  | { enabled: false }
  | {
      enabled: true
      mission: SpyMission | null
      skips_left: number
      points: number
      done: number
      rank: number | null
      players: number
      top: { name: string; points: number; me: boolean }[]
    }

export async function loadSpyState(token: string, guest: Guest, skip = false): Promise<SpyState | null> {
  const { data, error } = await supabase.rpc('spy_state', { p_token: token, p_guest_key: guest.key, p_skip: skip })
  return error ? null : (data as SpyState)
}

export const pointsLabel = (n: number) => (n === 1 ? '1 punto' : `${n} puntos`)
export const LEVELS: Record<number, string> = { 1: 'Fácil', 2: 'Media', 3: 'Difícil' }

export const dayLink = (token: string) => `${window.location.origin}/dia/${token}`

export const photoUrl = (path: string) => supabase.storage.from(PHOTOS_BUCKET).getPublicUrl(path).data.publicUrl

// Quién es este celular en esta boda: su nombre y una llave para poder quitar sus propias fotos
export type Guest = { name: string; key: string }
const guestStorageKey = (token: string) => `lazo-dia-${token}`

export function loadGuest(token: string): Guest | null {
  try {
    const g = JSON.parse(localStorage.getItem(guestStorageKey(token)) ?? 'null')
    return g && typeof g.name === 'string' && typeof g.key === 'string' ? g : null
  } catch {
    return null
  }
}

export function saveGuest(token: string, name: string, key?: string): Guest {
  const g = { name: name.trim().slice(0, 60), key: key ?? crypto.randomUUID() }
  localStorage.setItem(guestStorageKey(token), JSON.stringify(g))
  return g
}

// Las fotos del celular pesan varios MB: se reducen a 2000 px antes de subir (WebP, o JPEG si el navegador
// no sabe hacer WebP, como Safari). Así una boda cabe en el plan gratuito.
async function compressPhoto(file: File): Promise<{ blob: Blob; ext: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const encode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
  let blob = await encode('image/webp', 0.8)
  let ext = 'webp'
  if (!blob || blob.type !== 'image/webp') {
    blob = await encode('image/jpeg', 0.82)
    ext = 'jpg'
  }
  if (!blob) throw new Error('unreadable')
  return { blob, ext, width: canvas.width, height: canvas.height }
}

export function dayErrorMessage(message: string) {
  if (message.includes('day_closed')) return 'La subida de fotos ya está cerrada.'
  if (message.includes('too_many_photos')) return 'Ya subiste el máximo de fotos desde este celular.'
  if (message.includes('premium_required')) return 'Las fotos del día de la boda son parte de Premium.'
  if (message.includes('spy_closed')) return 'El juego de espías ya terminó. Tu foto no se subió.'
  if (message.includes('mission_not_active')) return 'Esa misión ya no está activa. Te asignamos otra.'
  if (message.includes('unreadable')) return 'No pudimos leer una de las fotos. Prueba con otra.'
  return 'No pudimos subir la foto. Revisa tu conexión e intenta de nuevo.'
}

export async function uploadDayPhoto(
  token: string,
  file: File,
  guest: Guest,
  missionId?: string,
): Promise<string | null> {
  let photo
  try {
    photo = await compressPhoto(file)
  } catch {
    return dayErrorMessage('unreadable')
  }
  const path = `${token}/${crypto.randomUUID()}.${photo.ext}`
  const up = await supabase.storage
    .from(PHOTOS_BUCKET)
    .upload(path, photo.blob, { contentType: photo.blob.type, cacheControl: '31536000' })
  if (up.error) return dayErrorMessage(up.error.message)
  const { error } = await supabase.rpc('add_day_photo', {
    p_token: token,
    p_path: path,
    p_guest_name: guest.name,
    p_guest_key: guest.key,
    p_width: photo.width,
    p_height: photo.height,
    p_mission: missionId,
  })
  return error ? dayErrorMessage(error.message) : null
}

export async function removeMyPhoto(photo: DayPhoto, guest: Guest): Promise<string | null> {
  const { data: path, error } = await supabase.rpc('remove_day_photo', { p_id: photo.id, p_guest_key: guest.key })
  if (error) return 'No pudimos quitar la foto.'
  // El archivo se borra después; si falla, la foto ya no aparece en la galería
  await supabase.storage.from(PHOTOS_BUCKET).remove([path as string])
  return null
}

/** Pareja o planner: quitar cualquier foto de su boda (archivo y registro) */
export async function removePhoto(photo: DayPhoto): Promise<string | null> {
  const files = await supabase.storage.from(PHOTOS_BUCKET).remove([photo.path])
  if (files.error) return files.error.message
  const { error } = await supabase.from('wedding_photos').delete().eq('id', photo.id)
  return error?.message ?? null
}

/** Descargar una foto con un nombre legible (el link público abriría la imagen en otra pestaña) */
export async function downloadPhoto(photo: DayPhoto, label: string) {
  const res = await fetch(photoUrl(photo.path))
  const blob = await res.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  const ext = photo.path.split('.').pop() ?? 'jpg'
  a.download = `${label} - ${photo.guest_name}.${ext}`.replace(/[\\/:*?"<>|]/g, '')
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Igual que en la base: sin mayúsculas, acentos ni espacios de más ("dávid " = "David") */
export const nameKey = (name: string) =>
  name.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Registra el nombre de este celular en la boda (o lo cambia). Dos celulares no pueden llamarse igual. */
export async function joinDayGuest(token: string, key: string, name: string): Promise<'ok' | 'taken' | 'error'> {
  const { error } = await supabase.rpc('join_day_guest', { p_token: token, p_guest_key: key, p_name: name })
  if (!error) return 'ok'
  return error.message.includes('name_taken') ? 'taken' : 'error'
}

export type DayChange = 'photos' | 'spy' | 'info' | 'reset'

/**
 * Avisos en vivo del día de la boda (fotos nuevas o quitadas, puntos del juego, fotos o juego
 * activados, link cambiado). El aviso no trae datos: quien lo recibe vuelve a pedir lo suyo.
 * Varios avisos seguidos (p. ej. una ráfaga de fotos) se juntan en una sola recarga.
 * Devuelve la función para dejar de escuchar.
 */
export function subscribeDay(token: string, onChange: (what: Set<DayChange>) => void) {
  let pending = new Set<DayChange>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const channel = supabase
    .channel(`day-${token}`)
    .on('broadcast', { event: 'change' }, ({ payload }) => {
      pending.add((payload as { what?: DayChange })?.what ?? 'photos')
      clearTimeout(timer)
      timer = setTimeout(() => {
        const what = pending
        pending = new Set()
        onChange(what)
      }, 400)
    })
    .subscribe()
  return () => {
    clearTimeout(timer)
    supabase.removeChannel(channel)
  }
}
