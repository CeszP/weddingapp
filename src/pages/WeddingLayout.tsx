import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import AccountMenu from '../components/AccountMenu'
import type { Database } from '../lib/database.types'

type Wedding = Database['public']['Tables']['weddings']['Row']

export type WeddingContext = { wedding: Wedding; reloadWedding: () => Promise<void> }

export default function WeddingLayout() {
  const { weddingId } = useParams<{ weddingId: string }>()
  const [wedding, setWedding] = useState<Wedding | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function loadWedding() {
    if (!weddingId) return
    const { data, error } = await supabase.from('weddings').select('*').eq('id', weddingId).single()
    if (error) setError(error.message)
    else setWedding(data)
  }

  useEffect(() => {
    loadWedding()
  }, [weddingId])

  if (error) return <p className="error">{error}</p>
  if (!wedding) return <p className="page-loading">Cargando boda...</p>

  return (
    <div className="wedding-layout">
      <header>
        <div className="top-bar">
          <Link to="/weddings" className="back-link">
            ← Tus bodas
          </Link>
          <AccountMenu />
        </div>
        <h1>{wedding.name}</h1>
        <nav>
          <NavLink to={`/weddings/${weddingId}`} end>
            Tablero
          </NavLink>
          <NavLink to={`/weddings/${weddingId}/gastos`}>Gastos</NavLink>
          <NavLink to={`/weddings/${weddingId}/vencimientos`}>Vencimientos</NavLink>
        </nav>
      </header>

      <main>
        <Outlet context={{ wedding, reloadWedding: loadWedding } satisfies WeddingContext} />
      </main>
    </div>
  )
}
