// Adornos para el separador entre secciones (Premium). Cada uno es una silueta SVG que se usa como
// máscara, así toma el color de la paleta de la invitación.
export type OrnamentId =
  | 'hojas'
  | 'olivo'
  | 'flor'
  | 'corazon'
  | 'anillos'
  | 'lazo'
  | 'estrellas'
  | 'rombo'
  | 'olas'
  | 'palomas'
  | 'campanas'
  | 'cempasuchil'

const lines = (gap: number) => `<path d='M4 12h${gap}M${120 - 4 - gap} 12h${gap}' stroke='black' stroke-width='1.2'/>`

function star(cx: number, cy: number, outer: number, inner: number) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`
  })
  return `<path d='M${pts.join('L')}Z'/>`
}

const leaf = (x: number, y: number, rot: number, rx = 6, ry = 2.5) =>
  `<ellipse cx='${x}' cy='${y}' rx='${rx}' ry='${ry}' transform='rotate(${rot} ${x} ${y})'/>`

// Paloma volando hacia la derecha; la otra es su reflejo
const dove =
  `<path d='M43 15l5-2c2-1 5-1 7-.5l2-2c1-1 3-.7 3.5.3l2 .4-1.9.7c-.6 2.1-2.6 4.1-6.6 4.6-3 .5-6 0-8-1z'/>` +
  `<path d='M50 12.8c0-3.8 2-7.8 6-9.3-1 3-1.5 6-2.5 9z'/>`

// Campana con badajo, centrada en el origen
const bell = `<path d='M-5 4c0-5 1-10 5-10s5 5 5 10l1.5 2h-13z'/><circle cx='0' cy='8' r='1.5'/>`

// Cempasúchil: dos coronas de pétalos separados y un botón al centro
const marigold = (cx: number, cy: number) =>
  Array.from({ length: 14 }, (_, k) => {
    const deg = (k * 360) / 14
    const a = (deg * Math.PI) / 180
    return leaf(+(cx + 7 * Math.cos(a)).toFixed(2), +(cy + 7 * Math.sin(a)).toFixed(2), deg, 3.2, 1.5)
  }).join('') +
  Array.from({ length: 9 }, (_, k) => {
    const deg = (k * 360) / 9 + 20
    const a = (deg * Math.PI) / 180
    return leaf(+(cx + 3.8 * Math.cos(a)).toFixed(2), +(cy + 3.8 * Math.sin(a)).toFixed(2), deg, 2.2, 1.1)
  }).join('') +
  `<circle cx='${cx}' cy='${cy}' r='1.5'/>`

const shapes: Record<OrnamentId, string> = {
  hojas:
    `<path d='M4 16h40M76 16h40M60 22V9' stroke='black' stroke-width='1.2'/>` +
    leaf(60, 6, 90, 5.5, 2.6) +
    leaf(53, 11, 35) +
    leaf(67, 11, -35) +
    leaf(52, 18, 15) +
    leaf(68, 18, -15),
  olivo:
    `<path d='M8 12h104' stroke='black' stroke-width='1.2'/>` +
    leaf(24, 8, -30) +
    leaf(36, 16, 30) +
    leaf(48, 8, -30) +
    leaf(72, 8, 30) +
    leaf(84, 16, -30) +
    leaf(96, 8, 30) +
    `<circle cx='60' cy='12' r='3.4'/>`,
  flor:
    lines(34) +
    `<circle cx='44' cy='12' r='2'/><circle cx='76' cy='12' r='2'/>` +
    `<path d='M60 1c3 4 3 7 0 9-3-2-3-5 0-9zm0 22c3-4 3-7 0-9-3 2-3 5 0 9zM49 12c4-3 7-3 9 0-2 3-5 3-9 0zm22 0c-4-3-7-3-9 0 2 3 5 3 9 0z'/>` +
    `<circle cx='60' cy='12' r='1.6'/>`,
  corazon:
    lines(36) +
    `<circle cx='46' cy='12' r='1.6'/><circle cx='74' cy='12' r='1.6'/>` +
    `<path d='M60 19.5C52 13.5 50.5 9.5 53 6.8c2.4-2.4 5.6-1.6 7 1 1.4-2.6 4.6-3.4 7-1 2.5 2.7 1 6.7-7 12.7z'/>`,
  anillos:
    lines(40) +
    `<circle cx='55' cy='12' r='6.5' fill='none' stroke='black' stroke-width='1.6'/>` +
    `<circle cx='65' cy='12' r='6.5' fill='none' stroke='black' stroke-width='1.6'/>`,
  lazo:
    lines(38) +
    `<path d='M60 12C54 5 46 5 47 12c-1 7 7 7 13 0zm0 0c6-7 14-7 13 0 1 7-7 7-13 0z' fill='none' stroke='black' stroke-width='1.4'/>` +
    `<path d='M60 12l-5 9M60 12l5 9' stroke='black' stroke-width='1.4'/><circle cx='60' cy='12' r='2.2'/>`,
  estrellas: lines(36) + star(60, 12, 7.5, 3.2) + star(47, 12, 3.6, 1.5) + star(73, 12, 3.6, 1.5),
  rombo:
    `<path d='M2 8h42M76 8h42M10 12h34M76 12h34M60 2l8 8-8 8-8-8z' stroke='black' fill='none'/>` +
    `<path d='M60 6l4 4-4 4-4-4z'/>`,
  palomas:
    lines(26) +
    `<g transform='translate(-22 -3.6) scale(1.3)'>${dove}</g>` +
    `<g transform='translate(142 -3.6) scale(-1.3 1.3)'>${dove}</g>`,
  campanas:
    lines(36) +
    `<g transform='translate(54.5 12) rotate(-16)'>${bell}</g><g transform='translate(65.5 12) rotate(16)'>${bell}</g>` +
    `<path d='M60 3.5c-2-2.5-5-2.5-4.5-.5.5 1.5 3 1 4.5.5zm0 0c2-2.5 5-2.5 4.5-.5-.5 1.5-3 1-4.5.5z'/>`,
  cempasuchil: lines(34) + leaf(44, 13, 20, 5, 2.2) + leaf(76, 13, -20, 5, 2.2) + marigold(60, 12),
  olas: `<path d='M4 12c7-6 14-6 21 0s14 6 21 0 14-6 21 0 14 6 21 0 14-6 21 0' stroke='black' stroke-width='1.6' fill='none'/>`,
}

export const ornaments: { id: OrnamentId; name: string }[] = [
  { id: 'hojas', name: 'Hojas' },
  { id: 'olivo', name: 'Olivo' },
  { id: 'flor', name: 'Flor' },
  { id: 'corazon', name: 'Corazón' },
  { id: 'anillos', name: 'Anillos' },
  { id: 'lazo', name: 'Lazo' },
  { id: 'estrellas', name: 'Estrellas' },
  { id: 'rombo', name: 'Rombo' },
  { id: 'olas', name: 'Olas' },
  { id: 'palomas', name: 'Palomas' },
  { id: 'campanas', name: 'Campanas' },
  { id: 'cempasuchil', name: 'Cempasúchil' },
]

export const isOrnament = (v: unknown): v is OrnamentId => ornaments.some((o) => o.id === v)

/** Variables CSS que dibujan el adorno (máscara, ancho y alto) */
export function ornamentVars(id: OrnamentId): Record<string, string> {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 24'>${shapes[id]}</svg>`
  return { '--orn': `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, '--orn-w': '120px', '--orn-h': '24px' }
}
