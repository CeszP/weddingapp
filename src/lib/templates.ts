// Plantillas de invitación: diseños terminados (paleta, tipografía, portada y adornos).
// La pareja elige uno; sus datos se acomodan solos. Los estilos viven en App.css (.tpl-*).

export type TemplateId = 'clasica' | 'jardin' | 'romantica' | 'moderna' | 'noche'

export type Template = {
  id: TemplateId
  name: string
  description: string
  /** Colores de muestra para la tarjeta del selector */
  swatch: [string, string, string]
}

export const templates: Template[] = [
  {
    id: 'clasica',
    name: 'Clásica',
    description: 'Crema y terracota, foto arriba',
    swatch: ['#fffaf4', '#c24e36', '#b7862b'],
  },
  {
    id: 'jardin',
    name: 'Jardín',
    description: 'Verde salvia, portada en arco',
    swatch: ['#f6f4ec', '#5c7a52', '#a3b18a'],
  },
  {
    id: 'romantica',
    name: 'Romántica',
    description: 'Rosa suave, nombres manuscritos',
    swatch: ['#fcf3f1', '#b05a6e', '#d9a5ac'],
  },
  {
    id: 'moderna',
    name: 'Moderna',
    description: 'Blanco y negro, nombres sobre la foto',
    swatch: ['#ffffff', '#111111', '#9a9a9a'],
  },
  {
    id: 'noche',
    name: 'Noche',
    description: 'Azul marino y dorado',
    swatch: ['#121826', '#d4b26a', '#39445a'],
  },
]

export function asTemplate(value: unknown): TemplateId {
  return templates.some((t) => t.id === value) ? (value as TemplateId) : 'clasica'
}

// Fuentes de cada plantilla: se descargan solo cuando la plantilla se usa
const fontLoaders: Record<TemplateId, () => Promise<unknown>[]> = {
  clasica: () => [], // Fraunces y DM Sans ya vienen con la app
  jardin: () => [import('@fontsource-variable/cormorant-garamond')],
  romantica: () => [import('@fontsource/great-vibes'), import('@fontsource-variable/cormorant-garamond')],
  moderna: () => [import('@fontsource-variable/montserrat')],
  noche: () => [import('@fontsource-variable/playfair-display')],
}

const loaded = new Set<TemplateId>()

export function loadTemplateFonts(id: TemplateId) {
  if (loaded.has(id)) return
  loaded.add(id)
  Promise.all(fontLoaders[id]()).catch(() => loaded.delete(id))
}
