import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { translateAuthError } from '../lib/authErrors'

// Destino del link "Elegir nueva contraseña" del correo. El link ya inicia sesión,
// así que solo pedimos la contraseña nueva.
export default function ResetPassword() {
  const { user, loading, linkError, updatePassword } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  if (loading) return <p className="page-loading">Cargando...</p>

  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-box">
          <h1>Enlace no válido</h1>
          <p className="auth-hint">
            {linkError
              ? 'El enlace para cambiar tu contraseña expiró o ya se usó.'
              : 'Para elegir una nueva contraseña, abre el enlace que te enviamos por correo.'}
          </p>
          <button type="button" onClick={() => navigate('/login', { state: { mode: 'recover' } })}>
            Pedir otro enlace
          </button>
        </div>
      </div>
    )
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setError(null)
    setSaving(true)
    const result = await updatePassword(password)
    setSaving(false)
    if (result.error) setError(translateAuthError(result.error))
    else navigate('/weddings', { replace: true })
  }

  return (
    <div className="auth-page">
      <form onSubmit={handleSubmit}>
        <h1>Nueva contraseña</h1>
        <p className="auth-hint">Para {user.email}</p>

        <label>
          Nueva contraseña
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete="new-password"
          />
        </label>

        <label>
          Repítela
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={6}
            autoComplete="new-password"
          />
        </label>

        {error && <p className="error">{error}</p>}

        <button type="submit" disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar contraseña'}
        </button>
      </form>
    </div>
  )
}
