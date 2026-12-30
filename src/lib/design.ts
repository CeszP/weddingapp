// Personalización de la invitación encima de la plantilla: paleta, color propio, letra, portada,
// adornos, orden de las secciones y sobre animado. Se guarda en invitation_details.design;
// lo que no se toca queda vacío y manda la plantilla.
import type { CSSProperties } from 'react'
import { covers, fonts, getFont, getTemplate } from './templates'
import type { Json } from './database.types'
import type { CoverId, FontId, Palette, TemplateId } from './templates'
import { isOrnament, ornaments, ornamentVars } from './ornaments'
import type { OrnamentId } from './ornaments'

export type SectionId = 'ceremony' | 'reception' | 'itinerary' | 'dress' | 'gifts' | 'gallery' | 'hashtag'
/** De la plantilla, línea, ninguno (gratis) o un adorno (Premium) */
export type Divider = 'template' | 'line' | 'none' | OrnamentId
export type MonogramId = 'none' | 'circle' | 'line' | 'wreath' | 'seal' | 'custom'

export const monograms: { id: MonogramId; name: string; premium: boolean }[] = [
  { id: 'none', name: 'Sin monograma', premium: false },
  { id: 'circle', name: 'Círculo', premium: false },
  { id: 'line', name: 'Líneas', premium: false },
  { id: 'wreath', name: 'Corona de hojas', premium: true },
  { id: 'seal', name: 'Sello', premium: true },
  { id: 'custom', name: 'El suyo', premium: true },
]

export const sectionNames: Record<SectionId, string> = {
  ceremony: 'Ceremonia',
  reception: 'Recepción',
  itinerary: 'Itinerario',
  dress: 'Código de vestimenta',
  gifts: 'Mesa de regalos',
  gallery: 'Galería',
  hashtag: 'Hashtag',
}

export const defaultOrder: SectionId[] = ['ceremony', 'reception', 'itinerary', 'dress', 'gifts', 'gallery', 'hashtag']

export type Design = {
  palette: number
  /** Color propio (Premium); reemplaza el acento de la paleta */
  color: string | null
  /** null = la letra de la plantilla */
  font: FontId | null
  /** null = la portada de la plantilla */
  cover: CoverId | null
  monogram: MonogramId
  /** Monograma propio (Premium): ruta en invitation-covers, 800 × 800 con fondo transparente */
  monogramImage: string | null
  divider: Divider
  /** Iconitos junto a los títulos de las secciones */
  icons: boolean
  countdown: boolean
  order: SectionId[]
  envelope: boolean
}

export const emptyDesign: Design = {
  palette: 0,
  color: null,
  font: null,
  cover: null,
  monogram: 'none',
  monogramImage: null,
  divider: 'template',
  icons: true,
  countdown: true,
  order: defaultOrder,
  envelope: false,
}

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

export function asDesign(value: unknown): Design {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const order = Array.isArray(v.order) ? v.order.filter((id): id is SectionId => defaultOrder.includes(id)) : []
  return {
    palette: typeof v.palette === 'number' && v.palette >= 0 ? Math.floor(v.palette) : 0,
    color: isHex(v.color) ? v.color.toLowerCase() : null,
    font: fonts.some((f) => f.id === v.font) ? (v.font as FontId) : null,
    cover: covers.some((c) => c.id === v.cover) ? (v.cover as CoverId) : null,
    // true = el monograma de antes (círculo)
    monogram:
      v.monogram === true ? 'circle' : monograms.some((m) => m.id === v.monogram) ? (v.monogram as MonogramId) : 'none',
    // monogram_image en la base; monogramImage en un borrador guardado en la pestaña
    monogramImage: [v.monogram_image, v.monogramImage].find((x): x is string => typeof x === 'string') ?? null,
    divider: v.divider === 'line' || v.divider === 'none' || isOrnament(v.divider) ? v.divider : 'template',
    icons: v.icons !== false,
    countdown: v.countdown !== false,
    order: [...new Set([...order, ...defaultOrder])],
    envelope: v.envelope === true,
  }
}

/** Lo que se guarda: solo lo que difiere de la plantilla (así la base calcula lo Premium igual que aquí) */
export function designRow(template: TemplateId, d: Design) {
  const t = getTemplate(template)
  const row: { [key: string]: Json } = {}
  if (d.palette > 0 && d.palette < t.palettes.length) row.palette = d.palette
  if (d.color) row.color = d.color
  if (d.font && d.font !== t.font) row.font = d.font
  if (d.cover && d.cover !== t.cover) row.cover = d.cover
  if (d.monogram === 'custom') {
    // Sin imagen no hay monograma propio
    if (d.monogramImage) Object.assign(row, { monogram: 'custom', monogram_image: d.monogramImage })
  } else if (d.monogram !== 'none') row.monogram = d.monogram
  if (d.divider !== 'template') row.divider = d.divider
  if (!d.icons) row.icons = false
  if (!d.countdown) row.countdown = false
  if (d.order.join() !== defaultOrder.join()) row.order = d.order
  if (d.envelope) row.envelope = true
  return row
}

export const effectiveFont = (template: TemplateId, d: Design) => d.font ?? getTemplate(template).font
export const effectiveCover = (template: TemplateId, d: Design) => d.cover ?? getTemplate(template).cover

// ===== Premium =====
// Misma regla que invitation_premium_features en la base (0039_more_ornaments.sql).
export function premiumFeatures(template: TemplateId, design: Design, gallery: string[]): string[] {
  const row = designRow(template, design)
  const out: string[] = []
  if (getTemplate(template).premium) out.push(`template:${template}`)
  if (row.color) out.push('color')
  if (row.font && getFont(row.font as FontId).premium) out.push(`font:${row.font}`)
  if (row.cover === 'full') out.push('cover:full')
  if (row.envelope) out.push('envelope')
  if (monograms.some((m) => m.premium && m.id === row.monogram)) out.push(`monogram:${row.monogram}`)
  if (gallery.length > 0) out.push('gallery')
  if (isOrnament(row.divider)) out.push(`divider:${row.divider}`)
  return out
}

export function featureLabel(feature: string) {
  const [kind, id] = feature.split(':')
  if (kind === 'template') return `la plantilla ${getTemplate(id as TemplateId).name}`
  if (kind === 'font') return `la letra ${getFont(id as FontId).name}`
  if (kind === 'color') return 'el color propio'
  if (kind === 'cover') return 'la portada con foto completa'
  if (kind === 'envelope') return 'el sobre animado'
  if (kind === 'gallery') return 'la galería'
  if (kind === 'divider') return `el adorno ${ornaments.find((o) => o.id === id)?.name ?? id}`
  if (kind === 'monogram')
    return id === 'custom'
      ? 'su propio monograma'
      : `el monograma ${monograms.find((m) => m.id === id)?.name.toLowerCase()}`
  return feature
}

// ===== Colores =====
const rgb = (h: string) => {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const hex = (c: number[]) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')

function luminance(h: string) {
  const [r, g, b] = rgb(h).map((v) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string) {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

export function mix(a: string, b: string, k: number) {
  const x = rgb(a)
  const y = rgb(b)
  return hex(x.map((v, i) => v * (1 - k) + y[i] * k))
}

const alpha = (h: string, a: number) => `rgba(${rgb(h).join(', ')}, ${a})`

/** El color propio se oscurece (o aclara) hasta que se lea sobre el fondo */
export function readableOn(color: string, bg: string) {
  const toward = luminance(bg) > 0.4 ? '#000000' : '#ffffff'
  let c = color
  for (let i = 0; i < 14 && contrast(c, bg) < 4.5; i++) c = mix(c, toward, 0.12)
  return c
}

function accentVars(accent: string, p: Palette): Record<string, string> {
  return {
    '--accent': accent,
    '--on-accent': contrast('#ffffff', accent) >= 4.5 ? '#ffffff' : p.dark ? p.bg : '#111111',
    '--accent-bg': alpha(accent, p.dark ? 0.12 : 0.1),
    '--accent-border': alpha(accent, 0.5),
    '--focus-ring': alpha(accent, 0.3),
  }
}

function paletteVars(p: Palette): Record<string, string> {
  return {
    colorScheme: p.dark ? 'dark' : 'light',
    '--inv-bg': p.bg,
    '--text': p.text,
    '--text-h': p.ink,
    '--border': mix(p.ink, p.bg, p.dark ? 0.8 : 0.86),
    '--gold': p.gold,
    '--gold-bg': alpha(p.gold, 0.14),
    '--input-bg': p.dark ? mix(p.bg, '#ffffff', 0.06) : '#ffffff',
    '--input-border': mix(p.ink, p.bg, p.dark ? 0.7 : 0.75),
    ...accentVars(p.accent, p),
  }
}

export function activePalette(template: TemplateId, d: Design): Palette {
  const t = getTemplate(template)
  return t.palettes[d.palette] ?? t.palettes[0]
}

/**
 * Variables CSS de la invitación. La paleta 0 y la letra de la plantilla ya están en App.css (.tpl-*),
 * así que solo se escribe lo que cambia: una invitación sin tocar se ve exactamente igual que antes.
 */
export function designStyle(template: TemplateId, d: Design): CSSProperties {
  const t = getTemplate(template)
  const pal = activePalette(template, d)
  const vars: Record<string, string> = {}
  if (d.palette > 0 && t.palettes[d.palette]) Object.assign(vars, paletteVars(pal))
  if (d.color) Object.assign(vars, accentVars(readableOn(d.color, pal.bg), pal))
  if (d.font && d.font !== t.font) {
    Object.assign(vars, { '--inv-names-transform': 'none', '--inv-names-spacing': 'normal' }, getFont(d.font).vars)
  }
  if (isOrnament(d.divider)) Object.assign(vars, ornamentVars(d.divider))
  return vars as CSSProperties
}

export function designClass(template: TemplateId, d: Design) {
  const divider = d.divider === 'template' ? '' : isOrnament(d.divider) ? ' orn-icon' : ` orn-${d.divider}`
  const dark = activePalette(template, d).dark ? ' inv-dark' : ''
  return `tpl-${template} cover-${effectiveCover(template, d)}${divider}${dark}${d.icons ? '' : ' no-icons'}`
}

/** "Ana & Luis" → "A & L"; "Albertana y Federico" → "A & F" */
export function initials(name: string) {
  const parts = name
    .split(/\s+(?:&|y|e|and)\s+|\s*&\s*/i)
    .map((s) => s.trim())
    .filter(Boolean)
  const letter = (s: string) => s.charAt(0).toUpperCase()
  return parts.length >= 2 ? `${letter(parts[0])} & ${letter(parts[1])}` : letter(name.trim())
}
