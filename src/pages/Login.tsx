import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/useAuth'
import { translateAuthError } from '../lib/authErrors'
import { pendingInvitePath } from '../lib/invites'

type Mode = 'signIn' | 'signUp' | 'resend' | 'recover'

const titles: Record<Mode, string> = {
  signIn: 'Iniciar sesión',
  signUp: 'Crear cuenta',
  resend: 'Confirma tu correo',
  recover: 'Recupera tu contraseña',
}

const submitLabels: Record<Mode, string> = {
  signIn: 'Entrar',
  signUp: 'Registrarme',
  resend: 'Reenviar correo de confirmación',
  recover: 'Enviarme el enlace',
}

// Error con el que regresa el link del correo de confirmación
function linkErrorMessage(code: string) {
  if (code === 'otp_expired')
    return 'El enlace de confirmación expiró o ya se usó. Escribe tu correo y te mandamos uno nuevo.'
  return 'No pudimos confirmar tu cuenta con ese enlace. Escribe tu correo y te mandamos uno nuevo.'
}

export default function Login() {
  const { user, linkError, clearLinkError, signIn, signUp, resendConfirmation, requestPasswordReset } =
    useAuth()
  // Otras pantallas pueden abrir un modo concreto: "Pedir otro enlace" → recover, invitación → signUp/signIn
  const state = useLocation().state as { mode?: Mode; inviteName?: string } | null
  const fromRecovery = state?.mode === 'recover'
  const [mode, setMode] = useState<Mode>(state?.mode ?? (linkError ? 'resend' : 'signIn'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(
    linkError && !fromRecovery ? linkErrorMessage(linkError) : null,
  )
  const [info, setInfo] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // El aviso del link se muestra una sola vez (no al volver a esta pantalla tras cerrar sesión)
  useEffect(() => {
    if (linkError) clearLinkError()
  }, [linkError, clearLinkError])

  if (user) return <Navigate to={pendingInvitePath() ?? '/weddings'} replace />

  function goTo(next: Mode) {
    setMode(next)
    setError(null)
    setInfo(null)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setSubmitting(true)

    if (mode === 'signIn') {
      const result = await signIn(email, password)
      if (result.error) {
        setError(translateAuthError(result.error))
        // Sin confirmar: se ofrece reenviar el correo
        if (result.error.toLowerCase().includes('email not confirmed')) setMode('resend')
      }
    } else if (mode === 'signUp') {
      const result = await signUp(email, password)
      if (result.error) setError(translateAuthError(result.error))
      else
        setInfo(`¡Listo! Te enviamos un correo a ${email}. Abre el enlace para confirmar tu cuenta (revisa también spam).`)
    } else if (mode === 'resend') {
      const result = await resendConfirmation(email)
      if (result.error) setError(translateAuthError(result.error))
      else setInfo(`Te enviamos un nuevo enlace a ${email}. Revisa tu bandeja (y spam).`)
    } else {
      const result = await requestPasswordReset(email)
      if (result.error) setError(translateAuthError(result.error))
      // No confirmamos si el correo existe: así nadie puede averiguar quién tiene cuenta
      else
        setInfo(`Si hay una cuenta con ${email}, te llegará un enlace para elegir una nueva contraseña (revisa también spam).`)
    }

    setSubmitting(false)
  }

  const needsPassword = mode === 'signIn' || mode === 'signUp'

  return (
    <div className="auth-page">
      <form onSubmit={handleSubmit}>
        <h1>{titles[mode]}</h1>

        {state?.inviteName && (mode === 'signIn' || mode === 'signUp') && (
          <p className="auth-hint">
            Para unirte a <strong>{state.inviteName}</strong>
            {mode === 'signUp' ? ', crea tu cuenta.' : ', inicia sesión.'}
          </p>
        )}

        {mode === 'recover' && (
          <p className="auth-hint">Escribe tu correo y te mandamos un enlace para elegir una nueva.</p>
        )}

        <label>
          Correo
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </label>

        {needsPassword && (
          <label>
            Contraseña
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
            />
          </label>
        )}

        {mode === 'signIn' && (
          <button type="button" className="link forgot-link" onClick={() => goTo('recover')}>
            ¿Olvidaste tu contraseña?
          </button>
        )}

        {error && <p className="error">{error}</p>}
        {info && <p className="info">{info}</p>}

        <button type="submit" disabled={submitting}>
          {submitLabels[mode]}
        </button>

        {mode === 'signIn' ? (
          <button type="button" className="link" onClick={() => goTo('signUp')}>
            ¿No tienes cuenta? Regístrate
          </button>
        ) : (
          <button type="button" className="link" onClick={() => goTo('signIn')}>
            {mode === 'signUp'
              ? 'Ya tengo cuenta, iniciar sesión'
              : mode === 'resend'
                ? 'Ya confirmé, iniciar sesión'
                : 'Volver a iniciar sesión'}
          </button>
        )}
      </form>
    </div>
  )
}
