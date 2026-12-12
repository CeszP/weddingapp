import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/useAuth'
import { clearPendingInvite, inviteErrorMessage, savePendingInvite } from '../lib/invites'
import { createPlannerProfile, loadPlannerProfile } from '../lib/roles'

type Info = {
  wedding_id: string | null
  wedding_name: string
  status: string
  role: string
  planner_name: string | null
}

const invalidMessages: Record<string, string> = {
  used: 'Este link ya se usó. Pide uno nuevo a quien te invitó.',
  expired: 'Este link venció. Pide uno nuevo a quien te invitó.',
  missing: 'Este link no es válido. Pide uno nuevo a quien te invitó.',
}

// /invitacion/:token — se abre desde el link que mandan por WhatsApp. Funciona con o sin sesión.
export default function Invite() {
  const { token = '' } = useParams<{ token: string }>()
  const { user, loading: authLoading, signOut } = useAuth()
  const navigate = useNavigate()
  const [info, setInfo] = useState<Info | null>(null)
  // Al planner se le pide el nombre de su negocio si aún no tiene cuenta de planner
  const [hasProfile, setHasProfile] = useState<boolean | null>(null)
  const [businessName, setBusinessName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)

  // Se vuelve a consultar al cambiar la sesión: el estado ("member") depende de quién la abre
  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    Promise.all([
      supabase.rpc('invite_info', { p_token: token }),
      user ? loadPlannerProfile(user.id) : Promise.resolve({ profile: null, error: null }),
    ]).then(([{ data }, { profile }]) => {
      if (cancelled) return
      // Token con formato inválido o inexistente: mismo mensaje
      const next = data?.[0] ?? {
        wedding_id: null,
        wedding_name: '',
        status: 'missing',
        role: 'couple',
        planner_name: null,
      }
      if (next.status === 'member') clearPendingInvite()
      setInfo(next)
      setHasProfile(!!profile)
    })
    return () => {
      cancelled = true
    }
  }, [token, user, authLoading])

  if (authLoading || !info) return <p className="page-loading">Cargando invitación...</p>

  if (info.status === 'member' && info.wedding_id) {
    return <Navigate to={`/weddings/${info.wedding_id}`} replace />
  }

  if (info.status !== 'valid') {
    return (
      <div className="auth-page">
        <div className="auth-box">
          <h1>Invitación no válida</h1>
          <p className="auth-hint">{invalidMessages[info.status] ?? invalidMessages.missing}</p>
          <Link to="/weddings" className="button-link" onClick={clearPendingInvite}>
            Ir a Lazo
          </Link>
        </div>
      </div>
    )
  }

  const asPlanner = info.role === 'planner'
  const needsBusiness = asPlanner && !!user && hasProfile === false

  function goToAuth(mode: 'signUp' | 'signIn') {
    savePendingInvite(token)
    navigate('/login', { state: { mode, inviteName: info?.wedding_name } })
  }

  async function join(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setJoining(true)
    if (needsBusiness) {
      const err = await createPlannerProfile(businessName)
      if (err) {
        setJoining(false)
        return setError(err)
      }
      setHasProfile(true)
    }
    const { data, error } = await supabase.rpc('accept_wedding_invite', { p_token: token })
    setJoining(false)
    if (error) return setError(inviteErrorMessage(error.message))
    clearPendingInvite()
    navigate(`/weddings/${data}`, { replace: true })
  }

  const kicker = asPlanner
    ? 'Te invitaron como wedding planner de'
    : info.planner_name
      ? `${info.planner_name} te invita a tu boda`
      : 'Te invitaron a organizar'
  const hint = asPlanner
    ? 'Organizarás la boda: tus servicios y lo que les cobras, invitados y mesas. El presupuesto de la pareja, sus otros gastos y la luna de miel son privados, salvo lo que decidan compartirte.'
    : info.planner_name
      ? 'Aquí verás lo que llevas contratado con tu planner y sus pagos, tus invitados y mesas. También puedes llevar tu propio presupuesto y la luna de miel.'
      : 'Aquí llevarán juntos el presupuesto, los pagos y los vencimientos de la boda.'

  return (
    <div className="auth-page">
      <div className="auth-box invite-box">
        <p className="invite-kicker">{kicker}</p>
        <h1>{info.wedding_name}</h1>
        <p className="auth-hint">{hint}</p>

        {user ? (
          <form onSubmit={join} className="invite-join">
            {needsBusiness && (
              <label>
                Nombre de tu negocio
                <input
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Así te verán las parejas"
                  required
                />
              </label>
            )}
            {error && <p className="error">{error}</p>}
            <button type="submit" disabled={joining || hasProfile === null}>
              {joining ? 'Uniéndote...' : asPlanner ? 'Organizar esta boda' : 'Unirme a la boda'}
            </button>
            <p className="invite-as">
              Entrarás como <strong>{user.email}</strong>.{' '}
              <button type="button" className="link" onClick={signOut}>
                No soy yo
              </button>
            </p>
          </form>
        ) : (
          <>
            <button type="button" onClick={() => goToAuth('signUp')}>
              Crear mi cuenta
            </button>
            <button type="button" className="secondary" onClick={() => goToAuth('signIn')}>
              Ya tengo cuenta
            </button>
          </>
        )}
      </div>
    </div>
  )
}
