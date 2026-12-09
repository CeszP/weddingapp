import { useEffect, useState } from 'react'
import { Check, Copy, Link2, MessageCircle, UserMinus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/useAuth'
import { inviteUrl } from '../lib/invites'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'

type Person = { user_id: string; email: string; role: string }
type ActiveInvite = { token: string; expires_at: string }

type Props = {
  open: boolean
  onClose: () => void
  wedding: { id: string; name: string }
}

// Quiénes organizan la boda + link para invitar a alguien más
export default function PeopleDialog({ open, onClose, wedding }: Props) {
  return (
    <Modal open={open} onClose={onClose} title="Quiénes organizan" subtitle={wedding.name}>
      <PeopleBody wedding={wedding} />
    </Modal>
  )
}

// Se monta al abrir el modal: así cada apertura trae los datos al día
function PeopleBody({ wedding }: { wedding: Props['wedding'] }) {
  const { user } = useAuth()
  const [people, setPeople] = useState<Person[] | null>(null)
  const [invite, setInvite] = useState<ActiveInvite | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [removing, setRemoving] = useState<Person | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      supabase.rpc('wedding_people', { w: wedding.id }),
      supabase
        .from('wedding_invites')
        .select('token, expires_at')
        .eq('wedding_id', wedding.id)
        .is('accepted_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]).then(([peopleRes, inviteRes]) => {
      if (cancelled) return
      const err = peopleRes.error ?? inviteRes.error
      if (err) return setError(err.message)
      setPeople(peopleRes.data ?? [])
      setInvite(inviteRes.data)
    })
    return () => {
      cancelled = true
    }
  }, [wedding.id, reloadKey])

  const reload = () => setReloadKey((k) => k + 1)
  const amOwner = people?.some((p) => p.user_id === user?.id && p.role === 'owner') ?? false

  async function createInvite() {
    setError(null)
    setBusy(true)
    const { error } = await supabase.rpc('create_wedding_invite', { w: wedding.id })
    setBusy(false)
    if (error) setError(error.message)
    else reload()
  }

  async function cancelInvite() {
    if (!invite) return
    setError(null)
    const { error } = await supabase.from('wedding_invites').delete().eq('token', invite.token)
    if (error) setError(error.message)
    else reload()
  }

  async function copyLink() {
    if (!invite) return
    await navigator.clipboard.writeText(inviteUrl(invite.token))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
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
    setRemoving(null)
    reload()
  }

  if (!people) return <div className="modal-body">{error ? <p className="error">{error}</p> : <p>Cargando...</p>}</div>

  const url = invite ? inviteUrl(invite.token) : ''
  const whatsappText = `Te invito a organizar la boda "${wedding.name}" conmigo en Lazo: ${url}`
  const expires = invite
    ? new Date(invite.expires_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })
    : ''

  return (
    <div className="modal-body">
      <ul className="people-list">
        {people.map((p) => (
          <li key={p.user_id}>
            <span className="person-email" title={p.email}>
              {p.email}
            </span>
            {p.user_id === user?.id && <span className="badge badge-couple">Tú</span>}
            <span className="person-role">{p.role === 'owner' ? 'Creó la boda' : 'Se unió con link'}</span>
            {amOwner && p.user_id !== user?.id && (
              <button
                type="button"
                className="icon-btn"
                title="Quitar acceso"
                aria-label={`Quitar acceso a ${p.email}`}
                onClick={() => setRemoving(p)}
              >
                <UserMinus size={16} />
              </button>
            )}
          </li>
        ))}
      </ul>

      <section className="invite-section">
        <h4>Invitar a alguien</h4>
        <p className="card-caption">
          Manda este link a tu pareja o a quien les ayude a organizar. Sirve una sola vez y vence en 7 días.
        </p>

        {invite ? (
          <>
            <div className="invite-link">
              <input readOnly value={url} aria-label="Link de invitación" onFocus={(e) => e.target.select()} />
              <button type="button" className="secondary btn-icon" onClick={copyLink}>
                {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copiado' : 'Copiar'}
              </button>
            </div>
            <a
              className="button-link btn-icon"
              href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={18} /> Enviar por WhatsApp
            </a>
            <p className="card-caption invite-expiry">
              Vence el {expires}.{' '}
              <button type="button" className="link" onClick={cancelInvite}>
                Cancelar link
              </button>
            </p>
          </>
        ) : (
          <button type="button" className="btn-icon" onClick={createInvite} disabled={busy}>
            <Link2 size={18} /> {busy ? 'Creando...' : 'Crear link de invitación'}
          </button>
        )}
      </section>

      {error && !removing && <p className="error">{error}</p>}

      <ConfirmDialog
        open={removing !== null}
        title="¿Quitar acceso?"
        subtitle={removing?.email}
        confirmLabel="Sí, quitar acceso"
        danger
        busy={busy}
        error={removing ? error : null}
        onConfirm={removePerson}
        onClose={() => setRemoving(null)}
      >
        <p className="confirm-warning">Ya no podrá ver ni editar esta boda. Puedes volver a invitar a esta persona después.</p>
      </ConfirmDialog>
    </div>
  )
}
