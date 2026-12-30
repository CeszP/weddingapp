import { Fragment, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Church, Clock, Gift as GiftIcon, Hash, Images, MapPin, PartyPopper, Shirt } from 'lucide-react'
import { daysUntil } from '../lib/dates'
import { asGifts, asItinerary, asPaths, coverUrl, formatFullDate, formatTime, mapLink } from '../lib/invitation'
import type { InvitationDetails } from '../lib/invitation'
import { asTemplate, loadFont } from '../lib/templates'
import { asDesign, designClass, designStyle, effectiveFont, initials } from '../lib/design'
import type { MonogramId, SectionId } from '../lib/design'

type Props = {
  weddingName: string
  eventDate: string | null
  details: Partial<InvitationDetails> | null
  cover: string | null
  /** Familia a la que va dirigida (en la vista previa, un ejemplo) */
  groupName: string
  passes: number
  /** Zona de confirmación */
  children?: ReactNode
}

// La invitación tal como la ve cada familia. Se usa en /i/:token y en la vista previa del editor.
export default function InvitationView({ weddingName, eventDate, details, cover, groupName, passes, children }: Props) {
  const d = details ?? {}
  const days = eventDate ? daysUntil(eventDate) : null
  const itinerary = asItinerary(d.itinerary).filter((i) => i.label)
  const gifts = asGifts(d.gifts).filter((g) => g.label)
  const gallery = asPaths(d.gallery)
  const template = asTemplate(d.template)
  const design = asDesign(d.design)
  const font = effectiveFont(template, design)
  const [envelope, setEnvelope] = useState<'closed' | 'opening' | 'open'>(design.envelope ? 'closed' : 'open')

  useEffect(() => loadFont(font), [font])
  // En el editor: al prender el sobre se vuelve a cerrar para verlo
  useEffect(() => setEnvelope(design.envelope ? 'closed' : 'open'), [design.envelope])

  const className = `invitation ${designClass(template, design)}`
  const style = designStyle(template, design)

  function open() {
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setEnvelope('opening')
    window.setTimeout(() => setEnvelope('open'), instant ? 0 : 1100)
  }

  if (envelope !== 'open') {
    return (
      <div className={`${className} envelope-screen`} style={style}>
        <p className="envelope-to">{groupName}</p>
        <div className={`envelope ${envelope}`} aria-hidden>
          <span className="envelope-back" />
          <span className="envelope-letter">{weddingName}</span>
          <span className="envelope-front" />
          <span className="envelope-flap" />
          <span className="envelope-seal">{initials(weddingName)}</span>
        </div>
        <button type="button" onClick={open} disabled={envelope === 'opening'}>
          Abrir invitación
        </button>
      </div>
    )
  }

  const sections: Record<SectionId, ReactNode> = {
    ceremony: (d.ceremony_name || d.ceremony_address || d.ceremony_time) && (
      <Place
        icon={<Church size={22} />}
        title="Ceremonia"
        name={d.ceremony_name ?? null}
        address={d.ceremony_address ?? null}
        time={d.ceremony_time ?? null}
        map={mapLink(d.ceremony_name ?? null, d.ceremony_address ?? null, d.ceremony_map_url ?? null)}
      />
    ),
    reception: (d.reception_name || d.reception_address || d.reception_time) && (
      <Place
        icon={<PartyPopper size={22} />}
        title="Recepción"
        name={d.reception_name ?? null}
        address={d.reception_address ?? null}
        time={d.reception_time ?? null}
        map={mapLink(d.reception_name ?? null, d.reception_address ?? null, d.reception_map_url ?? null)}
      />
    ),
    itinerary: itinerary.length > 0 && (
      <section className="invitation-section">
        <h2>
          <Clock size={20} /> Itinerario
        </h2>
        <ol className="itinerary">
          {itinerary.map((i, idx) => (
            <li key={idx}>
              <span className="itinerary-time">{formatTime(i.time)}</span>
              <span>{i.label}</span>
            </li>
          ))}
        </ol>
      </section>
    ),
    dress: d.dress_code && (
      <section className="invitation-section">
        <h2>
          <Shirt size={20} /> Código de vestimenta
        </h2>
        <p>{d.dress_code}</p>
      </section>
    ),
    gifts: (gifts.length > 0 || d.gifts_note) && (
      <section className="invitation-section">
        <h2>
          <GiftIcon size={20} /> Mesa de regalos
        </h2>
        {d.gifts_note && <p className="invitation-pre">{d.gifts_note}</p>}
        {gifts.length > 0 && (
          <div className="gift-links">
            {gifts.map((g, idx) =>
              g.url ? (
                <a key={idx} href={g.url} target="_blank" rel="noreferrer" className="gift-link">
                  {g.label}
                </a>
              ) : (
                <span key={idx} className="gift-link">
                  {g.label}
                </span>
              ),
            )}
          </div>
        )}
      </section>
    ),
    gallery: gallery.length > 0 && (
      <section className="invitation-section">
        <h2>
          <Images size={20} /> Galería
        </h2>
        <div className={`invitation-gallery ${gallery.length === 1 ? 'single' : ''}`}>
          {gallery.map((path) => (
            <a key={path} href={coverUrl(path) ?? undefined} target="_blank" rel="noreferrer">
              <img src={coverUrl(path) ?? undefined} alt="" loading="lazy" />
            </a>
          ))}
        </div>
      </section>
    ),
    hashtag: d.hashtag && (
      <section className="invitation-section">
        <h2>
          <Hash size={20} /> Compartan sus fotos
        </h2>
        <p className="invitation-hashtag">{d.hashtag}</p>
      </section>
    ),
  }

  return (
    <article className={className} style={style}>
      {/* Portada y nombres juntos: según la portada, los nombres van debajo o encima de la foto */}
      <div className={`invitation-top ${cover ? '' : 'no-cover'}`}>
        {cover ? (
          <img className="invitation-cover" src={cover} alt="" />
        ) : (
          <div className="invitation-cover invitation-cover-empty" aria-hidden />
        )}

        <header className="invitation-hero">
          <Monogram style={design.monogram} image={design.monogramImage} text={initials(weddingName)} />
          <p className="invitation-kicker">Nos casamos</p>
          <h1>{weddingName}</h1>
          {eventDate && <p className="invitation-date">{formatFullDate(eventDate)}</p>}
          {design.countdown && days !== null && days > 0 && (
            <p className="invitation-countdown">{days === 1 ? '¡Es mañana!' : `Faltan ${days} días`}</p>
          )}
        </header>
      </div>
      <div className="invitation-ornament" aria-hidden />

      <section className="invitation-for">
        <p className="invitation-to">{groupName}</p>
        <p>
          {passes === 1
            ? 'Nos encantaría que nos acompañes en este día. Reservamos un lugar para ti.'
            : `Nos encantaría que nos acompañen en este día. Reservamos ${passes} lugares para ustedes.`}
        </p>
      </section>

      {d.message && <p className="invitation-message">{d.message}</p>}

      {design.order.map((id) => sections[id] && <Fragment key={id}>{sections[id]}</Fragment>)}

      {children}
    </article>
  )
}

// Hojas de la corona: una rama a la izquierda (de abajo hacia arriba) que se refleja a la derecha
const wreathLeaves = Array.from({ length: 8 }, (_, i) => {
  const deg = 100 + i * 20
  const a = (deg * Math.PI) / 180
  return { x: 50 + 40 * Math.cos(a), y: 50 + 40 * Math.sin(a), rotate: deg + 90 - 28 }
})

function Wreath() {
  const branch = (
    <>
      <path d="M43 89.4A40 40 0 0 1 30 15.4" fill="none" stroke="currentColor" strokeWidth="1" />
      {wreathLeaves.map((l, i) => (
        <ellipse
          key={i}
          cx={l.x}
          cy={l.y}
          rx="7"
          ry="2.8"
          transform={`rotate(${l.rotate} ${l.x} ${l.y})`}
          fill="currentColor"
        />
      ))}
    </>
  )
  return (
    <svg viewBox="0 0 100 100" className="mono-wreath-art" aria-hidden>
      {branch}
      <g transform="translate(100 0) scale(-1 1)">{branch}</g>
    </svg>
  )
}

function Monogram({ style, image, text }: { style: MonogramId; image: string | null; text: string }) {
  if (style === 'none') return null
  if (style === 'custom') {
    const src = coverUrl(image)
    return src ? <img className="invitation-monogram mono-custom" src={src} alt="" /> : null
  }
  return (
    <p className={`invitation-monogram mono-${style}`} aria-hidden>
      {style === 'wreath' && <Wreath />}
      <span>{text}</span>
    </p>
  )
}

function Place(props: {
  icon: ReactNode
  title: string
  name: string | null
  address: string | null
  time: string | null
  map: string | null
}) {
  const { icon, title, name, address, time, map } = props
  return (
    <section className="invitation-section invitation-place">
      <h2>
        {icon} {title}
      </h2>
      {time && <p className="place-time">{formatTime(time)}</p>}
      {name && <p className="place-name">{name}</p>}
      {address && <p className="place-address">{address}</p>}
      {map && (
        <a href={map} target="_blank" rel="noreferrer" className="place-map">
          <MapPin size={16} /> Ver en el mapa
        </a>
      )}
    </section>
  )
}
