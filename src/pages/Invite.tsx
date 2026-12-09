import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/useAuth'
import { clearPendingInvite, inviteErrorMessage, savePendingInvite } from '../lib/invites'

type Info = { wedding_id: string | null; wedding_name: string; status: string }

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
  const [error, setError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)

  // Se vuelve a consultar al cambiar la sesión: el estado ("member") depende de quién la abre
  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    supabase.rpc('invite_info', { p_token: token }).then(({ data }) => {
      if (cancelled) return
      // Token con formato inválido o inexistente: mismo mensaje
      const next = data?.[0] ?? { wedding_id: null, wedding_name: '', status: 'missing' }
      if (next.status === 'member') clearPendingInvite()
      setInfo(next)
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

  function goToAuth(mode: 'signUp' | 'signIn') {
    savePendingInvite(token)
    navigate('/login', { state: { mode, inviteName: info?.wedding_name } })
  }

  async function join() {
    setError(null)
    setJoining(true)
    const { data, error } = await supabase.rpc('accept_wedding_invite', { p_token: token })
    setJoining(false)
    if (error) return setError(inviteErrorMessage(error.message))
    clearPendingInvite()
    navigate(`/weddings/${data}`, { replace: true })
  }

  return (
    <div className="auth-page">
      <div className="auth-box invite-box">
        <p className="invite-kicker">Te invitaron a organizar</p>
        <h1>{info.wedding_name}</h1>
        <p className="auth-hint">Aquí llevarán juntos el presupuesto, los pagos y los vencimientos de la boda.</p>

        {user ? (
          <>
            {error && <p className="error">{error}</p>}
            <button type="button" onClick={join} disabled={joining}>
              {joining ? 'Uniéndote...' : 'Unirme a la boda'}
            </button>
            <p className="invite-as">
              Entrarás como <strong>{user.email}</strong>.{' '}
              <button type="button" className="link" onClick={signOut}>
                No soy yo
              </button>
            </p>
          </>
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
