import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

type Props = {
  className: string
  style: CSSProperties
  groupName: string
  weddingName: string
  dateText: string | null
  initials: string
  onOpened: () => void
}

// Duración total de la apertura (debe coincidir con las animaciones de App.css)
const OPEN_MS = 2600

// Contorno irregular del sello de cera
const sealPath = (() => {
  const pts = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2
    const r = 46 + 2.2 * Math.sin(a * 5) + 1.4 * Math.sin(a * 9 + 1) + 0.8 * Math.sin(a * 17)
    return `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`
  })
  return `M${pts.join('L')}Z`
})()

// Pétalos que salen al abrir: dirección, giro y retraso de cada uno
const petals = Array.from({ length: 14 }, (_, i) => {
  const side = i % 2 === 0 ? -1 : 1
  const spread = 30 + ((i * 37) % 110)
  return {
    '--dx': `${side * spread}px`,
    '--dy': `${-120 - ((i * 53) % 90)}px`,
    '--fall': `${60 + ((i * 29) % 80)}px`,
    '--rot': `${side * (120 + ((i * 47) % 200))}deg`,
    '--delay': `${0.95 + (i % 7) * 0.06}s`,
  } as CSSProperties
})

function Seal({ initials }: { initials: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <defs>
        <radialGradient id={`wax-${id}`} cx="38%" cy="32%" r="75%">
          <stop offset="0%" className="wax-light" />
          <stop offset="55%" className="wax-mid" />
          <stop offset="100%" className="wax-dark" />
        </radialGradient>
      </defs>
      <path d={sealPath} fill={`url(#wax-${id})`} />
      <circle cx="50" cy="50" r="33" className="wax-ring" />
      <text x="50" y="50" dy="0.36em" textAnchor="middle" className="wax-emboss">
        {initials}
      </text>
      <text x="50" y="50" dy="0.36em" textAnchor="middle" className="wax-text">
        {initials}
      </text>
    </svg>
  )
}

// Sobre con sello de cera: se abre con un toque y deja salir la tarjeta antes de la invitación
export default function Envelope({ className, style, groupName, weddingName, dateText, initials, onOpened }: Props) {
  const [opening, setOpening] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function open() {
    if (opening) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onOpened()
    setOpening(true)
    timer.current = window.setTimeout(onOpened, OPEN_MS)
  }

  return (
    <div className={`${className} envelope-screen ${opening ? 'opening' : 'idle'}`} style={style}>
      <p className="envelope-to">{groupName}</p>
      <div className="envelope">
        <span className="env-part env-back" />
        <span className="env-letter" aria-hidden>
          <small>Nos casamos</small>
          <strong>{weddingName}</strong>
          {dateText && <em>{dateText}</em>}
        </span>
        <span className="env-part env-left" />
        <span className="env-part env-right" />
        <span className="env-part env-bottom" />
        <span className="env-part env-flap">
          <span className="flap-out" />
          <span className="flap-in" />
        </span>
        <button type="button" className="env-seal" onClick={open} aria-label="Abrir invitación">
          <span className="seal-whole">
            <Seal initials={initials} />
          </span>
          <span className="seal-half seal-left">
            <Seal initials={initials} />
          </span>
          <span className="seal-half seal-right">
            <Seal initials={initials} />
          </span>
        </button>
        <span className="env-petals" aria-hidden>
          {petals.map((p, i) => (
            <i key={i} style={p} />
          ))}
        </span>
      </div>
      <p className="envelope-hint">Toca el sello para abrir</p>
      <button type="button" className="envelope-open" onClick={open} disabled={opening}>
        Abrir invitación
      </button>
    </div>
  )
}
