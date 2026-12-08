import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'

// Supabase responde en inglés; traducimos los errores comunes
function translateAuthError(message: string) {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.'
  if (m.includes('email not confirmed'))
    return 'Aún no confirmas tu correo. Busca el mensaje que te enviamos (revisa también spam).'
  if (m.includes('user already registered')) return 'Ese correo ya tiene cuenta. Inicia sesión.'
  if (m.includes('rate limit') || m.includes('security purposes'))
    return 'Demasiados intentos. Espera un momento y vuelve a intentarlo.'
  if (m.includes('password should be')) return 'La contraseña debe tener al menos 6 caracteres.'
  return message
}

// Error con el que regresa el link del correo de confirmación
function linkErrorMessage(code: string) {
  if (code === 'otp_expired')
    return 'El enlace de confirmación expiró o ya se usó. Escribe tu correo y te mandamos uno nuevo.'
  return 'No pudimos confirmar tu cuenta con ese enlace. Escribe tu correo y te mandamos uno nuevo.'
}

export default function Login() {
  const { user, linkError, signIn, signUp, resendConfirmation } = useAuth()
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(linkError ? linkErrorMessage(linkError) : null)
  const [info, setInfo] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Se ofrece reenviar cuando el link falló o cuando intentan entrar sin haber confirmado
  const [canResend, setCanResend] = useState(Boolean(linkError))

  if (user) return <Navigate to="/weddings" replace />

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setSubmitting(true)

    const result = mode === 'signIn' ? await signIn(email, password) : await signUp(email, password)

    if (result.error) {
      setError(translateAuthError(result.error))
      setCanResend(result.error.toLowerCase().includes('email not confirmed'))
    } else if (mode === 'signUp') {
      setInfo(`¡Listo! Te enviamos un correo a ${email}. Abre el enlace para confirmar tu cuenta (revisa también spam).`)
    }
    setSubmitting(false)
  }

  async function handleResend() {
    if (!email) {
      setError('Escribe tu correo para reenviarte el enlace.')
      return
    }
    setError(null)
    setInfo(null)
    setSubmitting(true)
    const result = await resendConfirmation(email)
    if (result.error) {
      setError(translateAuthError(result.error))
    } else {
      setCanResend(false)
      setInfo(`Te enviamos un nuevo enlace a ${email}. Revisa tu bandeja (y spam).`)
    }
    setSubmitting(false)
  }

  return (
    <div className="auth-page">
      <form onSubmit={handleSubmit}>
        <h1>{canResend ? 'Confirma tu correo' : mode === 'signIn' ? 'Iniciar sesión' : 'Crear cuenta'}</h1>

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

        {!canResend && (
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

        {error && <p className="error">{error}</p>}
        {info && <p className="info">{info}</p>}

        {canResend ? (
          <button type="button" disabled={submitting} onClick={handleResend}>
            Reenviar correo de confirmación
          </button>
        ) : (
          <button type="submit" disabled={submitting}>
            {mode === 'signIn' ? 'Entrar' : 'Registrarme'}
          </button>
        )}

        <button
          type="button"
          className="link"
          onClick={() => {
            if (canResend) {
              setCanResend(false)
              setMode('signIn')
              setError(null)
              setInfo(null)
              return
            }
            setMode(mode === 'signIn' ? 'signUp' : 'signIn')
            setError(null)
            setInfo(null)
          }}
        >
          {canResend
            ? 'Ya confirmé, iniciar sesión'
            : mode === 'signIn'
              ? '¿No tienes cuenta? Regístrate'
              : 'Ya tengo cuenta, iniciar sesión'}
        </button>
      </form>
    </div>
  )
}
