// Plantillas de invitación: diseños terminados (paleta, tipografía, portada y adornos).
// La pareja elige uno y luego lo ajusta (src/lib/design.ts). Los estilos viven en App.css (.tpl-*).

export type TemplateId =
  | 'clasica'
  | 'minimalista'
  | 'jardin'
  | 'romantica'
  | 'moderna'
  | 'noche'
  | 'hacienda'
  | 'deco'
  | 'mediterranea'
  | 'botanica'
  | 'playa'
export type FontId = 'fraunces' | 'josefin' | 'cormorant' | 'vibes' | 'playfair' | 'montserrat'
export type CoverId = 'top' | 'arch' | 'circle' | 'full' | 'none'

/** Colores de una paleta. La primera de cada plantilla es la de su CSS. */
export type Palette = {
  name: string
  bg: string
  /** Texto normal */
  text: string
  /** Títulos y nombres */
  ink: string
  accent: string
  gold: string
  dark?: boolean
}

export type Template = {
  id: TemplateId
  name: string
  description: string
  premium: boolean
  isNew?: boolean
  font: FontId
  cover: CoverId
  palettes: Palette[]
}

const p = (
  name: string,
  bg: string,
  text: string,
  ink: string,
  accent: string,
  gold: string,
  dark = false,
): Palette => ({
  name,
  bg,
  text,
  ink,
  accent,
  gold,
  dark,
})

export const templates: Template[] = [
  {
    id: 'clasica',
    name: 'Clásica',
    description: 'Crema y terracota, foto arriba',
    premium: false,
    font: 'fraunces',
    cover: 'top',
    palettes: [
      p('Terracota', '#fffaf4', '#6e5d53', '#2b1d17', '#c24e36', '#b7862b'),
      p('Oliva', '#fbf8f1', '#5e5f4c', '#2a2a1f', '#5f6d31', '#9a7b2e'),
      p('Vino', '#fdf6f4', '#6f5257', '#2b1518', '#8c2f39', '#b0803a'),
      p('Azul polvo', '#f7f8fb', '#56606f', '#1e2633', '#3f5f80', '#9a7b4f'),
    ],
  },
  {
    id: 'minimalista',
    name: 'Minimalista',
    description: 'Una sola letra, sin foto ni adornos',
    premium: false,
    isNew: true,
    font: 'josefin',
    cover: 'none',
    palettes: [
      p('Blanco', '#ffffff', '#555555', '#1a1a1a', '#1a1a1a', '#1a1a1a'),
      p('Arena', '#f6f1ea', '#6b6158', '#2b2621', '#6f5c47', '#6f5c47'),
      p('Salvia', '#f3f5f1', '#56625a', '#1f2a22', '#4b6652', '#4b6652'),
    ],
  },
  {
    id: 'jardin',
    name: 'Jardín',
    description: 'Verde salvia, portada en arco',
    premium: true,
    font: 'cormorant',
    cover: 'arch',
    palettes: [
      p('Salvia', '#f6f4ec', '#5f6657', '#2f3b2c', '#5c7a52', '#7d8f4e'),
      p('Eucalipto', '#f2f6f4', '#55665f', '#1c2b27', '#3d6b62', '#5f8a7d'),
      p('Lavanda', '#f6f4f9', '#625b70', '#272233', '#5e4f86', '#8a76a8'),
    ],
  },
  {
    id: 'romantica',
    name: 'Romántica',
    description: 'Rosa suave, nombres manuscritos',
    premium: true,
    font: 'vibes',
    cover: 'circle',
    palettes: [
      p('Rosa', '#fcf3f1', '#7a5c60', '#4a2a30', '#b05a6e', '#b0707d'),
      p('Durazno', '#fdf4ee', '#7d6155', '#3a2219', '#b0573a', '#b87454'),
      p('Malva', '#f8f2f6', '#735a6a', '#2f1f2b', '#86506f', '#9a6b87'),
    ],
  },
  {
    id: 'moderna',
    name: 'Moderna',
    description: 'Blanco y negro, nombres sobre la foto',
    premium: true,
    font: 'montserrat',
    cover: 'full',
    palettes: [
      p('Blanco y negro', '#ffffff', '#5a5a5a', '#111111', '#111111', '#111111'),
      p('Grafito', '#f4f4f2', '#5c5c58', '#1d1d1b', '#3b3b38', '#3b3b38'),
      p('Arena', '#f7f3ee', '#6a6258', '#22201c', '#7b6a55', '#7b6a55'),
    ],
  },
  {
    id: 'noche',
    name: 'Noche',
    description: 'Fondo oscuro con dorado',
    premium: true,
    font: 'playfair',
    cover: 'full',
    palettes: [
      p('Marino', '#121826', '#b9c0cf', '#f4efe6', '#d4b26a', '#d4b26a', true),
      p('Esmeralda', '#0f241f', '#b5c4bd', '#ece6d6', '#cfae5e', '#cfae5e', true),
      p('Vino', '#24121a', '#cdb8bf', '#f1e4dc', '#d9a76a', '#d9a76a', true),
    ],
  },
  {
    id: 'hacienda',
    name: 'Hacienda',
    description: 'Azul talavera y flor, muy mexicana',
    premium: true,
    isNew: true,
    font: 'cormorant',
    cover: 'arch',
    palettes: [
      p('Talavera', '#fbf7ef', '#4f5670', '#1d2a4a', '#1f4fa0', '#b8862b'),
      p('Bugambilia', '#fdf5f7', '#6e5466', '#3a1830', '#b02a66', '#b8862b'),
      p('Barro', '#f8f0e6', '#6e5a4c', '#3a2418', '#a84b27', '#4f7a5f'),
    ],
  },
  {
    id: 'deco',
    name: 'Art déco',
    description: 'Negro y oro, líneas geométricas',
    premium: true,
    isNew: true,
    font: 'josefin',
    cover: 'top',
    palettes: [
      p('Negro y oro', '#141414', '#c9c1ae', '#f3ead7', '#d4af37', '#d4af37', true),
      p('Esmeralda', '#0f2a24', '#bfc9bf', '#efe6d2', '#c9a54a', '#c9a54a', true),
      p('Marfil', '#f7f1e3', '#5d5648', '#1c1c1c', '#8a6a22', '#8a6a22'),
    ],
  },
  {
    id: 'mediterranea',
    name: 'Mediterránea',
    description: 'Cal blanca, azul mar y limón',
    premium: true,
    isNew: true,
    font: 'playfair',
    cover: 'arch',
    palettes: [
      p('Egeo', '#fbf8f1', '#4d5b6b', '#14324f', '#2a6f97', '#c9961f'),
      p('Olivo', '#f8f6ee', '#5b604c', '#2c3422', '#5f6d31', '#b8862b'),
      p('Amalfi', '#fffaf0', '#6a5a4a', '#3a2618', '#b4552a', '#2a6f97'),
    ],
  },
  {
    id: 'botanica',
    name: 'Botánica',
    description: 'Hojas y manchas de acuarela',
    premium: true,
    isNew: true,
    font: 'cormorant',
    cover: 'circle',
    palettes: [
      p('Hojas', '#f9f7f2', '#5d675c', '#2e3b2f', '#4a7656', '#b98b5e'),
      p('Eucalipto rosado', '#fbf5f3', '#6e5a5c', '#3b2a2c', '#a3555f', '#7d9a7e'),
      p('Terracota', '#faf4ec', '#6f5a4c', '#3a271c', '#a95732', '#6f8a5b'),
    ],
  },
  {
    id: 'playa',
    name: 'Playa',
    description: 'Turquesa y arena, olas suaves',
    premium: true,
    isNew: true,
    font: 'montserrat',
    cover: 'full',
    palettes: [
      p('Turquesa', '#f6fbfb', '#4c6b77', '#12384a', '#177f84', '#c28a45'),
      p('Atardecer', '#fff7f1', '#74574f', '#3d2320', '#b54b2a', '#e0a458'),
      p('Arena', '#faf6ef', '#6d6458', '#2f2a24', '#8a6c45', '#4f8f95'),
    ],
  },
]

export function asTemplate(value: unknown): TemplateId {
  return templates.some((t) => t.id === value) ? (value as TemplateId) : 'clasica'
}

export function getTemplate(id: TemplateId): Template {
  return templates.find((t) => t.id === id) ?? templates[0]
}

export type Font = {
  id: FontId
  name: string
  premium: boolean
  /** Variables CSS que pone en la invitación */
  vars: Record<string, string>
}

export const fonts: Font[] = [
  {
    id: 'fraunces',
    name: 'Fraunces',
    premium: false,
    vars: {
      '--heading': "'Fraunces Variable', Georgia, serif",
      '--inv-names-font': "'Fraunces Variable', Georgia, serif",
      '--inv-names-size': '48px',
      '--inv-names-weight': '500',
    },
  },
  {
    id: 'josefin',
    name: 'Josefin Sans',
    premium: false,
    vars: {
      '--heading': "'Josefin Sans Variable', 'DM Sans Variable', sans-serif",
      '--inv-names-font': "'Josefin Sans Variable', 'DM Sans Variable', sans-serif",
      '--inv-names-size': '36px',
      '--inv-names-weight': '300',
      '--inv-names-transform': 'uppercase',
      '--inv-names-spacing': '0.16em',
    },
  },
  {
    id: 'cormorant',
    name: 'Cormorant',
    premium: true,
    vars: {
      '--heading': "'Cormorant Garamond Variable', Georgia, serif",
      '--inv-names-font': "'Cormorant Garamond Variable', Georgia, serif",
      '--inv-names-size': '58px',
      '--inv-names-weight': '500',
    },
  },
  {
    id: 'vibes',
    name: 'Manuscrita',
    premium: true,
    vars: {
      '--heading': "'Cormorant Garamond Variable', Georgia, serif",
      '--inv-names-font': "'Great Vibes', 'Cormorant Garamond Variable', cursive",
      '--inv-names-size': '66px',
      '--inv-names-weight': '400',
    },
  },
  {
    id: 'playfair',
    name: 'Playfair',
    premium: true,
    vars: {
      '--heading': "'Playfair Display Variable', Georgia, serif",
      '--inv-names-font': "'Playfair Display Variable', Georgia, serif",
      '--inv-names-size': '50px',
      '--inv-names-weight': '500',
    },
  },
  {
    id: 'montserrat',
    name: 'Montserrat',
    premium: true,
    vars: {
      '--heading': "'Montserrat Variable', 'DM Sans Variable', sans-serif",
      '--inv-names-font': "'Montserrat Variable', 'DM Sans Variable', sans-serif",
      '--inv-names-size': '38px',
      '--inv-names-weight': '300',
      '--inv-names-transform': 'uppercase',
      '--inv-names-spacing': '0.14em',
    },
  },
]

export function getFont(id: FontId): Font {
  return fonts.find((f) => f.id === id) ?? fonts[0]
}

export const covers: { id: CoverId; name: string; premium: boolean }[] = [
  { id: 'top', name: 'Foto arriba', premium: false },
  { id: 'arch', name: 'En arco', premium: false },
  { id: 'circle', name: 'En círculo', premium: false },
  { id: 'full', name: 'Foto completa', premium: true },
  { id: 'none', name: 'Sin foto', premium: false },
]

// Fuentes: se descargan solo cuando se usan
const fontLoaders: Record<FontId, () => Promise<unknown>[]> = {
  fraunces: () => [], // Fraunces y DM Sans ya vienen con la app
  josefin: () => [import('@fontsource-variable/josefin-sans')],
  cormorant: () => [import('@fontsource-variable/cormorant-garamond')],
  vibes: () => [import('@fontsource/great-vibes'), import('@fontsource-variable/cormorant-garamond')],
  playfair: () => [import('@fontsource-variable/playfair-display')],
  montserrat: () => [import('@fontsource-variable/montserrat')],
}

const loaded = new Set<FontId>()

export function loadFont(id: FontId) {
  if (loaded.has(id)) return
  loaded.add(id)
  Promise.all(fontLoaders[id]()).catch(() => loaded.delete(id))
}
