import { useEffect, useState } from 'react'
import { Check, Copy, Link2, MessageCircle, UserMinus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/useAuth'
import { inviteUrl } from '../lib/invites'
import type { Access, Role } from '../lib/roles'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'

type Person = { user_id: string; email: string; role: string; is_creator: boolean }
type ActiveInvite = { token: string; expires_at: string; role: string }

type Props = {
  open: boolean
  onClose: () => void
  wedding: { id: string; name: string; planner_id: string | null }
  access: Access
  /** Cambió quién organiza (entró o salió el planner) */
  onChanged: () => void
}

// Quiénes organizan la boda + links para invitar a la pareja o a su wedding planner
export default function PeopleDialog({ open, onClose, wedding, access, onChanged }: Props) {
  return (
    <Modal open={open} onClose={onClose} title="Personas de la boda" subtitle="Invita o quita a quienes la organizan">
      <PeopleBody wedding={wedding} access={access} onChanged={onChanged} />
    </Modal>
  )
}

// Se monta al abrir el modal: así cada apertura trae los datos al día
function PeopleBody({ wedding, access, onChanged }: Omit<Props, 'open' | 'onClose'>) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [people, setPeople] = useState<Person[] | null>(null)
  const [invites, setInvites] = useState<ActiveInvite[]>([])
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<Person | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      supabase.rpc('wedding_people', { w: wedding.id }),
      supabase
        .from('wedding_invites')
        .select('token, expires_at, role')
        .eq('wedding_id', wedding.id)
        .is('accepted_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }),
    ]).then(([peopleRes, inviteRes]) => {
      if (cancelled) return
      const err = peopleRes.error ?? inviteRes.error
      if (err) return setError(err.message)
      setPeople(peopleRes.data ?? [])
      setInvites(inviteRes.data ?? [])
    })
    return () => {
      cancelled = true
    }
  }, [wedding.id, reloadKey])

  const reload = () => setReloadKey((k) => k + 1)
  const isPlanner = (p: Person) => p.role === 'planner'

  // Organiza quita a cualquiera; la pareja también puede quitar a su planner
  const canRemove = (p: Person) =>
    p.user_id !== user?.id && (access.canManage || (access.role === 'couple' && isPlanner(p)))

  async function createInvite(role: Role) {
    setError(null)
    setBusy(true)
    const { error } = await supabase.rpc('create_wedding_invite', { w: wedding.id, p_role: role })
    setBusy(false)
    if (error) setError(error.message)
    else reload()
  }

  async function cancelInvite(token: string) {
    setError(null)
    const { error } = await supabase.from('wedding_invites').delete().eq('token', token)
    if (error) setError(error.message)
    else reload()
  }

  async function removePerson() {
    if (!removing) return
    setBusy(true)
    const { error } = await supabase
      .from('wedding_members')
      .delete()
      .eq('wedding_id', wedding.id)
      .eq('user_id', removing.user_id)
    setBusy(false)
    if (error) return setError(error.message)
    const wasPlanner = isPlanner(removing)
    setRemoving(null)
    reload()
    if (wasPlanner) onChanged()
  }

  async function leave() {
    if (!user) return
    setBusy(true)
    const { error } = await supabase
      .from('wedding_members')
      .delete()
      .eq('wedding_id', wedding.id)
      .eq('user_id', user.id)
    setBusy(false)
    if (error) return setError(error.message)
    navigate('/weddings', { replace: true })
  }

  if (!people) return <div className="modal-body">{error ? <p className="error">{error}</p> : <p>Cargando...</p>}</div>

  const coupleInvite = invites.find((i) => i.role === 'couple')
  const plannerInvite = invites.find((i) => i.role === 'planner')
  const hasCouple = people.some((p) => p.role === 'couple')
  // Al planner solo lo invita la pareja, y solo si la boda aún no tiene uno
  const canInvitePlanner = access.role === 'couple' && !wedding.planner_id

  const coupleText =
    access.role === 'planner'
      ? `${access.plannerName ?? 'Tu wedding planner'} te invita a ver y organizar tu boda "${wedding.name}" en Lazo: `
      : `Te invito a organizar la boda "${wedding.name}" conmigo en Lazo: `

  return (
    <div className="modal-body">
      <ul className="people-list">
        {people.map((p) => (
          <li key={p.user_id}>
            <span className="person-email" title={p.email}>
              {p.email}
            </span>
            {p.user_id === user?.id && <span className="badge badge-couple">Tú</span>}
            <span className="person-role">
              {isPlanner(p)
                ? `Wedding planner${access.plannerName ? ` · ${access.plannerName}` : ''}`
                : p.is_creator
                  ? 'Creó la boda'
                  : 'Pareja'}
            </span>
            {canRemove(p) && (
              <button
                type="button"
                className="link danger-link person-remove"
                aria-label={`Quitar acceso a ${p.email}`}
                onClick={() => setRemoving(p)}
              >
                <UserMinus size={15} aria-hidden /> {isPlanner(p) ? 'Quitar planner' : 'Quitar acceso'}
              </button>
            )}
          </li>
        ))}
      </ul>

      <InviteBlock
        title={
          access.role === 'planner'
            ? hasCouple
              ? 'Invitar a alguien más de la pareja'
              : 'Invitar a la pareja'
            : 'Invitar a tu pareja'
        }
        caption={
          access.role === 'planner'
            ? 'Con este link los novios entran a su boda: ven tus servicios y pagos, invitados y mesas, y llevan su propio presupuesto y luna de miel.'
            : 'Manda este link a tu pareja o a quien les ayude a organizar (familia, amigos). Ven y editan todo como tú.'
        }
        invite={coupleInvite}
        shareText={coupleText}
        busy={busy}
        onCreate={() => createInvite('couple')}
        onCancel={cancelInvite}
      />

      {canInvitePlanner && (
        <InviteBlock
          title="Invitar a su wedding planner"
          caption="Tu planner organizará la boda: registra sus servicios y lo que les cobra, y ve invitados y mesas. No ve tu presupuesto, tus otros gastos ni la luna de miel, salvo lo que decidas compartir."
          invite={plannerInvite}
          shareText={`Te invito a organizar nuestra boda "${wedding.name}" en Lazo como wedding planner: `}
          busy={busy}
          onCreate={() => createInvite('planner')}
          onCancel={cancelInvite}
          createLabel="Crear link para el planner"
        />
      )}

      {access.role === 'planner' && hasCouple && (
        <p className="card-caption leave-row">
          ¿Ya no organizas esta boda?{' '}
          <button type="button" className="link" onClick={leave} disabled={busy}>
            Dejar de organizarla
          </button>
        </p>
      )}

      {error && !removing && <p className="error">{error}</p>}

      <ConfirmDialog
        open={removing !== null}
        title={removing && isPlanner(removing) ? '¿Quitar a su wedding planner?' : '¿Quitar acceso?'}
        subtitle={removing?.email}
        confirmLabel="Sí, quitar acceso"
        danger
        busy={busy}
        error={removing ? error : null}
        onConfirm={removePerson}
        onClose={() => setRemoving(null)}
      >
        <p className="confirm-warning">
          {removing && isPlanner(removing)
            ? 'Ya no podrá ver la boda. Los servicios que registró pasan a ser de ustedes y podrán editarlos.'
            : 'Ya no podrá ver ni editar esta boda. Puedes volver a invitar a esta persona después.'}
        </p>
      </ConfirmDialog>
    </div>
  )
}

function InviteBlock(props: {
  title: string
  caption: string
  invite: ActiveInvite | undefined
  shareText: string
  busy: boolean
  onCreate: () => void
  onCancel: (token: string) => void
  createLabel?: string
}) {
  const { title, caption, invite, shareText, busy, onCreate, onCancel, createLabel } = props
  const [copied, setCopied] = useState(false)
  const url = invite ? inviteUrl(invite.token) : ''
  const expires = invite
    ? new Date(invite.expires_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })
    : ''

  async function copyLink() {
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="invite-section">
      <h4>{title}</h4>
      <p className="card-caption">{caption}</p>

      {invite ? (
        <>
          <div className="invite-link">
            <input readOnly value={url} aria-label={`Link: ${title}`} onFocus={(e) => e.target.select()} />
            <button type="button" className="secondary btn-icon" onClick={copyLink}>
              {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <a
            className="button-link btn-icon"
            href={`https://wa.me/?text=${encodeURIComponent(shareText + url)}`}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={18} /> Enviar por WhatsApp
          </a>
          <p className="card-caption invite-expiry">
            Sirve una vez y vence el {expires}.{' '}
            <button type="button" className="link" onClick={() => onCancel(invite.token)}>
              Cancelar link
            </button>
          </p>
        </>
      ) : (
        <button type="button" className="btn-icon" onClick={onCreate} disabled={busy}>
          <Link2 size={18} /> {busy ? 'Creando...' : (createLabel ?? 'Crear link de invitación')}
        </button>
      )}
    </section>
  )
}
