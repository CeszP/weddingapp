import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'

type AuthContextValue = {
  user: User | null
  session: Session | null
  loading: boolean
  /** Código de error si el usuario llegó desde un link de correo que falló (p. ej. 'otp_expired') */
  linkError: string | null
  clearLinkError: () => void
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signUp: (email: string, password: string) => Promise<{ error: string | null }>
  resendConfirmation: (email: string) => Promise<{ error: string | null }>
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>
  updatePassword: (password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

// Si el link del correo expiró o ya se usó, Supabase regresa con #error_code=... en la URL.
// Lo leemos al cargar el módulo, antes de que el router redirija y se pierda.
const initialLinkError =
  new URLSearchParams(window.location.hash.slice(1)).get('error_code') ??
  new URLSearchParams(window.location.search).get('error_code')

const confirmRedirect = () => `${window.location.origin}/weddings`
const resetRedirect = () => `${window.location.origin}/nueva-contrasena`

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [linkError, setLinkError] = useState(initialLinkError)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return { error: error?.message ?? null }
  }

  async function signUp(email: string, password: string) {
    // El link del correo regresa al mismo origen (localhost o Vercel), ya con sesión iniciada
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: confirmRedirect() },
    })
    return { error: error?.message ?? null }
  }

  async function resendConfirmation(email: string) {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: confirmRedirect() },
    })
    return { error: error?.message ?? null }
  }

  async function requestPasswordReset(email: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: resetRedirect() })
    return { error: error?.message ?? null }
  }

  // El link de recuperación ya inicia sesión; aquí solo se cambia la contraseña
  async function updatePassword(password: string) {
    const { error } = await supabase.auth.updateUser({ password })
    return { error: error?.message ?? null }
  }

  async function signOut() {
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        session,
        loading,
        linkError,
        clearLinkError: () => setLinkError(null),
        signIn,
        signUp,
        resendConfirmation,
        requestPasswordReset,
        updatePassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
