import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'

export default function Login() {
  const { user, signIn, signUp } = useAuth()
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (user) return <Navigate to="/weddings" replace />

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setSubmitting(true)

    const result = mode === 'signIn' ? await signIn(email, password) : await signUp(email, password)

    if (result.error) {
      setError(result.error)
    } else if (mode === 'signUp') {
      setInfo('Cuenta creada. Revisa tu correo para confirmar antes de iniciar sesión.')
    }
    setSubmitting(false)
  }

  return (
    <div className="auth-page">
      <form onSubmit={handleSubmit}>
        <h1>{mode === 'signIn' ? 'Iniciar sesión' : 'Crear cuenta'}</h1>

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

        {error && <p className="error">{error}</p>}
        {info && <p className="info">{info}</p>}

        <button type="submit" disabled={submitting}>
          {mode === 'signIn' ? 'Entrar' : 'Registrarme'}
        </button>

        <button
          type="button"
          className="link"
          onClick={() => {
            setMode(mode === 'signIn' ? 'signUp' : 'signIn')
            setError(null)
            setInfo(null)
          }}
        >
          {mode === 'signIn' ? '¿No tienes cuenta? Regístrate' : 'Ya tengo cuenta, iniciar sesión'}
        </button>
      </form>
    </div>
  )
}
