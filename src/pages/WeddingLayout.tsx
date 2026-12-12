import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { UserPlus } from 'lucide-react'
import AccountMenu from '../components/AccountMenu'
import PeopleDialog from '../components/PeopleDialog'
import type { Database } from '../lib/database.types'

type Wedding = Database['public']['Tables']['weddings']['Row']

export type WeddingContext = { wedding: Wedding; reloadWedding: () => void }

export default function WeddingLayout() {
  const { weddingId } = useParams<{ weddingId: string }>()
  const [wedding, setWedding] = useState<Wedding | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showPeople, setShowPeople] = useState(false)
  // Subirlo vuelve a leer la boda (p. ej. tras cambiar el número de invitados desde el tablero)
  const [version, setVersion] = useState(0)
  const reloadWedding = () => setVersion((v) => v + 1)
  const { pathname } = useLocation()
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!weddingId) return
    // Si cambian de boda antes de que llegue la respuesta, se ignora la anterior
    let cancelled = false
    supabase
      .from('weddings')
      .select('*')
      .eq('id', weddingId)
      .single()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setError(error.message)
        else setWedding(data)
      })
    return () => {
      cancelled = true
    }
  }, [weddingId, version])

  // En celular las pestañas se deslizan: la activa siempre queda a la vista
  useEffect(() => {
    navRef.current?.querySelector('a.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [pathname, wedding])

  if (error) return <p className="error">{error}</p>
  if (!wedding) return <p className="page-loading">Cargando boda...</p>

  return (
    <div className="wedding-layout">
      <header className="app-header">
        <div className="top-bar">
          <Link to="/weddings" className="back-link">
            ← Tus bodas
          </Link>
          <AccountMenu />
        </div>
        <div className="title-row">
          <h1>{wedding.name}</h1>
          <button type="button" className="secondary btn-icon" onClick={() => setShowPeople(true)}>
            <UserPlus size={16} /> Compartir
          </button>
        </div>
        <nav ref={navRef}>
          <NavLink to={`/weddings/${weddingId}`} end>
            Tablero
          </NavLink>
          <NavLink to={`/weddings/${weddingId}/gastos`}>Gastos</NavLink>
          <NavLink to={`/weddings/${weddingId}/vencimientos`}>Vencimientos</NavLink>
          <NavLink to={`/weddings/${weddingId}/invitados`}>Invitados</NavLink>
          <NavLink to={`/weddings/${weddingId}/mesas`}>Mesas</NavLink>
          <NavLink to={`/weddings/${weddingId}/luna-de-miel`}>Luna de miel</NavLink>
        </nav>
      </header>

      <main className="app-main">
        <Outlet context={{ wedding, reloadWedding } satisfies WeddingContext} />
      </main>

      <PeopleDialog open={showPeople} onClose={() => setShowPeople(false)} wedding={wedding} />
    </div>
  )
}
