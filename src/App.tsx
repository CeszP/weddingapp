import { Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import ProtectedRoute from './lib/ProtectedRoute'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Invite from './pages/Invite'
import Weddings from './pages/Weddings'
import WeddingLayout from './pages/WeddingLayout'
import Dashboard from './pages/Dashboard'
import Expenses from './pages/Expenses'
import Upcoming from './pages/Upcoming'
import Guests from './pages/Guests'
import InvitationEditor from './pages/InvitationEditor'
import PublicInvitation from './pages/PublicInvitation'
import Tables from './pages/Tables'
import Honeymoon from './pages/Honeymoon'
import Requests from './pages/Requests'
import Banquet from './pages/Banquet'
import Packages from './pages/Packages'
import WeddingDay from './pages/WeddingDay'
import DayPage from './pages/DayPage'

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/weddings" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/nueva-contrasena" element={<ResetPassword />} />
      <Route path="/invitacion/:token" element={<Invite />} />

      <Route
        path="/weddings"
        element={
          <ProtectedRoute>
            <Weddings />
          </ProtectedRoute>
        }
      />

      <Route
        path="/paquetes"
        element={
          <ProtectedRoute>
            <Packages />
          </ProtectedRoute>
        }
      />

      <Route
        path="/weddings/:weddingId"
        element={
          <ProtectedRoute>
            <WeddingLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="gastos" element={<Expenses />} />
        <Route path="vencimientos" element={<Upcoming />} />
        <Route path="invitados" element={<Guests />} />
        <Route path="invitados/invitacion" element={<InvitationEditor />} />
        <Route path="mesas" element={<Tables />} />
        <Route path="luna-de-miel" element={<Honeymoon />} />
        <Route path="solicitudes" element={<Requests />} />
        <Route path="banquete" element={<Banquet />} />
        <Route path="dia" element={<WeddingDay />} />
      </Route>

      {/* Invitación de cada familia: pública, sin cuenta */}
      <Route path="/i/:token" element={<PublicInvitation />} />
      <Route path="/dia/:token" element={<DayPage />} />
    </Routes>
  )
}

export default App
