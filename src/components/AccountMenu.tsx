import { LogOut } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'

// Correo de la sesión activa + cerrar sesión. Al salir, ProtectedRoute manda a /login.
export default function AccountMenu() {
  const { user, signOut } = useAuth()

  return (
    <div className="account">
      <span className="account-email" title={user?.email}>
        {user?.email}
      </span>
      <button type="button" className="icon-btn account-out" onClick={signOut} title="Cerrar sesión">
        <LogOut size={16} /> Salir
      </button>
    </div>
  )
}
