import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Briefcase, UserPlus } from 'lucide-react'
import AccountMenu from '../components/AccountMenu'
import PeopleDialog from '../components/PeopleDialog'
import { useAuth } from '../lib/useAuth'
import { loadWedding } from '../lib/roles'
import type { Access, Wedding } from '../lib/roles'
import { supabase } from '../lib/supabase'
import { fetchRequests } from '../lib/requests'
import type { ChangeRequest } from '../lib/requests'
import type { Lock } from '../lib/locks'

export type WeddingContext = {
  wedding: Wedding
  access: Access
  reloadWedding: () => void
  /** Cierres de invitados, banquete y mesas (solo bodas con planner) */
  locks: Lock[]
  /** Solicitudes de cambio (solo bodas con planner), al día en vivo */
  requests: ChangeRequest[]
  reloadRequests: () => void
}

const noRequests: ChangeRequest[] = []

export default function WeddingLayout() {
  const { weddingId } = useParams<{ weddingId: string }>()
  const { user } = useAuth()
  const [data, setData] = useState<{ wedding: Wedding; access: Access; locks: Lock[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // ?invitar=1 (recién creada por un planner): abrir directo el link para la pareja
  const [searchParams, setSearchParams] = useSearchParams()
  const [showPeople, setShowPeople] = useState(() => searchParams.get('invitar') === '1')
  // Subirlo vuelve a leer la boda (p. ej. tras cambiar el número de invitados desde el tablero)
  const [version, setVersion] = useState(0)
  const reloadWedding = () => setVersion((v) => v + 1)
  const { pathname } = useLocation()
  const navRef = useRef<HTMLElement>(null)
  const [requests, setRequests] = useState<ChangeRequest[]>([])
  const hasPlanner = !!data?.wedding.planner_id

  const reloadRequests = useCallback(() => {
    if (!weddingId) return
    fetchRequests(weddingId).then(({ requests }) => setRequests(requests))
  }, [weddingId])

  // En vivo: la pareja ve al momento si el planner aprobó, y el planner ve llegar lo que le piden
  useEffect(() => {
    if (!weddingId || !hasPlanner) return
    let cancelled = false
    fetchRequests(weddingId).then(({ requests }) => {
      if (!cancelled) setRequests(requests)
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(reloadRequests, 300)
    }
    const channel = supabase
      .channel(`requests-${weddingId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'change_requests', filter: `wedding_id=eq.${weddingId}` },
        refresh,
      )
      .subscribe()
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(channel)
    }
  }, [weddingId, hasPlanner, reloadRequests])

  useEffect(() => {
    if (searchParams.get('invitar') === '1') setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    if (!weddingId || !user) return
    // Si cambian de boda antes de que llegue la respuesta, se ignora la anterior
    let cancelled = false
    loadWedding(weddingId, user.id).then((res) => {
      if (cancelled) return
      if ('error' in res) setError(res.error)
      else setData(res)
    })
    return () => {
      cancelled = true
    }
  }, [weddingId, user, version])

  // En celular las pestañas se deslizan: la activa siempre queda a la vista
  useEffect(() => {
    navRef.current?.querySelector('a.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [pathname, data])

  if (error) return <p className="error">{error}</p>
  if (!data) return <p className="page-loading">Cargando boda...</p>
  const { wedding, access, locks } = data
  const pending = hasPlanner ? requests.filter((r) => r.status === 'pending').length : 0

  return (
    <div className="wedding-layout">
      <header className="app-header">
        <div className="top-bar">
          <Link to="/weddings" className="back-link">
            {access.role === 'planner' ? '← Mis bodas' : '← Tus bodas'}
          </Link>
          <AccountMenu />
        </div>
        <div className="title-row">
          <div className="title-block">
            <h1>{wedding.name}</h1>
            {access.plannerName && (
              <p className="wedding-subline">
                <Briefcase size={14} aria-hidden />
                {access.role === 'planner'
                  ? `La organizas como ${access.plannerName}`
                  : `Organiza ${access.plannerName}`}
              </p>
            )}
          </div>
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
          <NavLink to={`/weddings/${weddingId}/banquete`}>Banquete</NavLink>
          <NavLink to={`/weddings/${weddingId}/dia`}>Día de la boda</NavLink>
          {/* La luna de miel es solo de la pareja */}
          {access.role === 'couple' && <NavLink to={`/weddings/${weddingId}/luna-de-miel`}>Luna de miel</NavLink>}
          {/* Con planner: lo que la pareja pide y él aprueba */}
          {hasPlanner && (
            <NavLink to={`/weddings/${weddingId}/solicitudes`}>
              Solicitudes
              {pending > 0 && (
                <span className="nav-count" aria-label={`${pending} pendientes`}>
                  {pending}
                </span>
              )}
            </NavLink>
          )}
        </nav>
      </header>

      <main className="app-main">
        <Outlet
          context={
            {
              wedding,
              access,
              reloadWedding,
              locks,
              requests: hasPlanner ? requests : noRequests,
              reloadRequests,
            } satisfies WeddingContext
          }
        />
      </main>

      <PeopleDialog
        open={showPeople}
        onClose={() => setShowPeople(false)}
        wedding={wedding}
        access={access}
        onChanged={reloadWedding}
      />
    </div>
  )
}
