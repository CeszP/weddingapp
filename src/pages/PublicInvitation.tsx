import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Check, CircleCheck, CircleX } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatLongDate, todayISO } from '../lib/dates'
import { coverUrl } from '../lib/invitation'
import type { InvitationDetails } from '../lib/invitation'
import InvitationView from '../components/InvitationView'

type Invitation = {
  wedding: { id: string; name: string; event_date: string | null }
  details: Partial<InvitationDetails> | null
  group: {
    name: string
    passes: number
    rsvp_status: 'pending' | 'attending' | 'declined'
    attending_count: number
    rsvp_message: string | null
  }
  guests: { id: string; name: string; attending: boolean | null }[]
}

type Row = { id: string | null; name: string; attending: boolean }

// Una fila por pase: primero las personas que ya tienen nombre, luego lugares para acompañantes
function rowsFor(inv: Invitation): Row[] {
  const named = inv.guests.map((g) => ({
    id: g.id,
    name: g.name,
    // Si aún no responden, se proponen todos como "van": solo desmarcan a quien no pueda
    attending: inv.group.rsvp_status === 'pending' ? true : g.attending === true,
  }))
  const free = Array.from({ length: Math.max(inv.group.passes - inv.guests.length, 0) }, () => ({
    id: null,
    name: '',
    attending: false,
  }))
  return [...named, ...free]
}

function rsvpErrorMessage(message: string) {
  if (message.includes('rsvp_closed')) return 'La fecha para confirmar ya pasó. Escríbeles directamente a los novios.'
  if (message.includes('too_many_guests')) return 'Son más personas que los lugares reservados.'
  return 'No pudimos guardar tu respuesta. Intenta de nuevo.'
}

// /i/:token — invitación de una familia. Pública: no necesita cuenta.
export default function PublicInvitation() {
  const { token = '' } = useParams<{ token: string }>()
  const [inv, setInv] = useState<Invitation | null | 'missing'>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [message, setMessage] = useState('')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    supabase.rpc('get_invitation', { p_token: token }).then(({ data }) => {
      if (cancelled) return
      if (!data) return setInv('missing')
      const loaded = data as unknown as Invitation
      setInv(loaded)
      setRows(rowsFor(loaded))
      setMessage(loaded.group.rsvp_message ?? '')
      setEditing(loaded.group.rsvp_status === 'pending')
    })
    return () => {
      cancelled = true
    }
  }, [token, reloadKey])

  if (inv === null) return <p className="page-loading">Cargando invitación...</p>

  if (inv === 'missing') {
    return (
      <div className="auth-page">
        <div className="auth-box">
          <h1>Invitación no encontrada</h1>
          <p className="auth-hint">Revisa que el link esté completo o pídeselo de nuevo a los novios.</p>
        </div>
      </div>
    )
  }

  const deadline = inv.details?.rsvp_deadline ?? null
  const closed = deadline !== null && todayISO() > deadline
  const going = rows.filter((r) => r.attending).length
  const passes = inv.group.passes

  function update(i: number, patch: Partial<Row>) {
    setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const { error } = await supabase.rpc('submit_rsvp', {
      p_token: token,
      p_guests: rows.map((r) => ({ id: r.id, name: r.name.trim(), attending: r.attending })),
      p_message: message,
    })
    setSaving(false)
    if (error) return setError(rsvpErrorMessage(error.message))
    setReloadKey((k) => k + 1)
  }

  const status = inv.group.rsvp_status

  return (
    <div className="invitation-page">
      <InvitationView
        weddingName={inv.wedding.name}
        eventDate={inv.wedding.event_date}
        details={inv.details}
        cover={coverUrl(inv.details?.cover_path ?? null)}
        groupName={inv.group.name}
        passes={passes}
      >
        <section className="invitation-section rsvp" id="confirmar">
          <h2>Confirma tu asistencia</h2>

          {!editing && status !== 'pending' && (
            <div className={`rsvp-done ${status}`}>
              {status === 'attending' ? <CircleCheck size={22} /> : <CircleX size={22} />}
              <div>
                <p className="rsvp-done-title">
                  {status === 'attending'
                    ? `¡Gracias! Registramos ${inv.group.attending_count} de ${passes} ${passes === 1 ? 'lugar' : 'lugares'}.`
                    : 'Nos avisaste que no podrán asistir. ¡Gracias por responder!'}
                </p>
                {status === 'attending' && (
                  <p className="rsvp-done-names">
                    {inv.guests
                      .filter((g) => g.attending)
                      .map((g) => g.name)
                      .join(', ')}
                  </p>
                )}
              </div>
            </div>
          )}

          {!editing && !closed && status !== 'pending' && (
            <button type="button" className="secondary" onClick={() => setEditing(true)}>
              Cambiar mi respuesta
            </button>
          )}

          {closed && (editing || status === 'pending') && (
            <p className="rsvp-note">
              La fecha para confirmar fue el {formatLongDate(deadline)}. Si necesitas cambiar algo, escríbeles
              directamente a los novios.
            </p>
          )}

          {editing && !closed && (
            <form onSubmit={submit} className="rsvp-form">
              {deadline && <p className="rsvp-note">Por favor confirma antes del {formatLongDate(deadline)}.</p>}
              <p className="rsvp-question">
                {passes === 1 ? '¿Podrás acompañarnos?' : '¿Quiénes nos acompañarán? Marca a quienes asistirán.'}
              </p>
              <ul className="rsvp-list">
                {rows.map((r, i) =>
                  r.id ? (
                    <li key={r.id}>
                      <label className={`rsvp-person ${r.attending ? 'on' : ''}`}>
                        <input
                          type="checkbox"
                          checked={r.attending}
                          onChange={(e) => update(i, { attending: e.target.checked })}
                        />
                        <span className="rsvp-check" aria-hidden>
                          <Check size={16} />
                        </span>
                        {r.name}
                      </label>
                    </li>
                  ) : (
                    <li key={`free-${i}`}>
                      <div className={`rsvp-person rsvp-free ${r.attending ? 'on' : ''}`}>
                        <label className="rsvp-free-check">
                          <input
                            type="checkbox"
                            checked={r.attending}
                            onChange={(e) => update(i, { attending: e.target.checked })}
                            aria-label={`Asiste ${r.name || 'acompañante'}`}
                          />
                          <span className="rsvp-check" aria-hidden>
                            <Check size={16} />
                          </span>
                        </label>
                        <input
                          value={r.name}
                          onChange={(e) =>
                            update(i, { name: e.target.value, attending: e.target.value.trim() !== '' || r.attending })
                          }
                          placeholder={inv.guests.length === 0 && i === 0 ? 'Tu nombre' : 'Nombre del acompañante'}
                          aria-label={`Nombre ${i + 1}`}
                          maxLength={120}
                          // Para acomodarlos en las mesas necesitamos el nombre de quien sí va
                          required={r.attending}
                        />
                      </div>
                    </li>
                  ),
                )}
              </ul>

              <label>
                Mensaje para los novios (opcional)
                <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={1000} />
              </label>

              {error && <p className="error">{error}</p>}

              <button type="submit" disabled={saving}>
                {saving
                  ? 'Enviando...'
                  : passes === 1
                    ? going === 0
                      ? 'No podré asistir'
                      : 'Confirmar mi asistencia'
                    : going === 0
                      ? 'No podremos asistir'
                      : `Confirmar ${going} ${going === 1 ? 'asistente' : 'asistentes'}`}
              </button>
              {status !== 'pending' && (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setRows(rowsFor(inv))
                    setEditing(false)
                  }}
                >
                  Cancelar
                </button>
              )}
            </form>
          )}
        </section>
      </InvitationView>
      <footer className="invitation-footer">Hecho con Lazo</footer>
    </div>
  )
}
