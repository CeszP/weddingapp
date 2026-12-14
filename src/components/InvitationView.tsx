import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Church, Clock, Gift as GiftIcon, MapPin, PartyPopper, Shirt } from 'lucide-react'
import { daysUntil } from '../lib/dates'
import { asGifts, asItinerary, formatFullDate, formatTime, mapLink } from '../lib/invitation'
import type { InvitationDetails } from '../lib/invitation'
import { asTemplate, loadTemplateFonts } from '../lib/templates'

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
  const template = asTemplate(d.template)

  useEffect(() => loadTemplateFonts(template), [template])

  return (
    <article className={`invitation tpl-${template}`}>
      {/* Portada y nombres juntos: según la plantilla, los nombres van debajo o encima de la foto */}
      <div className={`invitation-top ${cover ? '' : 'no-cover'}`}>
        {cover ? (
          <img className="invitation-cover" src={cover} alt="" />
        ) : (
          <div className="invitation-cover invitation-cover-empty" aria-hidden />
        )}

        <header className="invitation-hero">
          <p className="invitation-kicker">Nos casamos</p>
          <h1>{weddingName}</h1>
          {eventDate && <p className="invitation-date">{formatFullDate(eventDate)}</p>}
          {days !== null && days > 0 && (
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

      {(d.ceremony_name || d.ceremony_address || d.ceremony_time) && (
        <Place
          icon={<Church size={22} />}
          title="Ceremonia"
          name={d.ceremony_name ?? null}
          address={d.ceremony_address ?? null}
          time={d.ceremony_time ?? null}
          map={mapLink(d.ceremony_name ?? null, d.ceremony_address ?? null, d.ceremony_map_url ?? null)}
        />
      )}

      {(d.reception_name || d.reception_address || d.reception_time) && (
        <Place
          icon={<PartyPopper size={22} />}
          title="Recepción"
          name={d.reception_name ?? null}
          address={d.reception_address ?? null}
          time={d.reception_time ?? null}
          map={mapLink(d.reception_name ?? null, d.reception_address ?? null, d.reception_map_url ?? null)}
        />
      )}

      {itinerary.length > 0 && (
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
      )}

      {d.dress_code && (
        <section className="invitation-section">
          <h2>
            <Shirt size={20} /> Código de vestimenta
          </h2>
          <p>{d.dress_code}</p>
        </section>
      )}

      {(gifts.length > 0 || d.gifts_note) && (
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
      )}

      {children}
    </article>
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
