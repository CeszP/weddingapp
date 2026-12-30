import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Briefcase, CalendarHeart, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/useAuth'
import { daysUntil, formatLongDate, todayISO } from '../lib/dates'
import { createPlannerProfile, loadPlannerProfile } from '../lib/roles'
import AccountMenu from '../components/AccountMenu'
import Modal from '../components/Modal'
import PlannerPortfolio from '../components/PlannerPortfolio'
import PlannerPlan from '../components/PlannerPlan'
import { PaymentBanner, usePaymentReturn } from '../components/Premium'
import {
  billingErrorMessage,
  loadPlannerQuota,
  loadSubscription,
  plannerPriceLabel,
  subscribePlanner,
} from '../lib/billing'
import type { PlannerQuota, Subscription } from '../lib/billing'
import { applyPackage, fetchPackages, packageTotals } from '../lib/packages'
import type { PackageWithItems } from '../lib/packages'
import { formatMoney } from '../lib/money'
import type { Database } from '../lib/database.types'

type WeddingRow = Database['public']['Tables']['weddings']['Row']
type WeddingCard = Pick<WeddingRow, 'id' | 'name' | 'event_date' | 'guest_estimate' | 'planner_id' | 'currency'> & {
  role: string
}

function countdownLabel(eventDate: string | null) {
  if (!eventDate) return 'Sin fecha todavía'
  const days = daysUntil(eventDate)
  if (days > 1) return `Faltan ${days} días`
  if (days === 1) return '¡Es mañana!'
  if (days === 0) return '¡Es hoy!'
  return 'Ya se celebró'
}

export default function Weddings() {
  const navigate = useNavigate()
  const { user } = useAuth()
  // Aviso al llegar de una boda a la que ya no tienen acceso
  const location = useLocation()
  const [notice, setNotice] = useState<string | null>((location.state as { notice?: string } | null)?.notice ?? null)
  const [weddings, setWeddings] = useState<WeddingCard[]>([])
  const [business, setBusiness] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [showCreate, setShowCreate] = useState(false)
  // Un planner elige si la boda es de un cliente o la suya
  const [forClient, setForClient] = useState(true)
  const [name, setName] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [guestEstimate, setGuestEstimate] = useState('')
  const [totalBudget, setTotalBudget] = useState('')
  const [creating, setCreating] = useState(false)
  const [packages, setPackages] = useState<PackageWithItems[]>([])
  const [packageId, setPackageId] = useState('')
  const [quota, setQuota] = useState<PlannerQuota | null>(null)
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [quotaVersion, setQuotaVersion] = useState(0)
  const [subscribing, setSubscribing] = useState(false)

  const [showPlanner, setShowPlanner] = useState(false)
  const [businessName, setBusinessName] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    Promise.all([
      supabase
        .from('weddings')
        .select('id, name, event_date, guest_estimate, planner_id, currency, wedding_members!inner(role, user_id)')
        .eq('wedding_members.user_id', user.id)
        .order('event_date', { ascending: true, nullsFirst: false }),
      loadPlannerProfile(user.id),
    ]).then(([{ data, error }, profileRes]) => {
      if (cancelled) return
      if (error || profileRes.error) setError(error?.message ?? profileRes.error)
      else {
        setWeddings(
          (data ?? []).map(({ wedding_members, ...w }) => ({ ...w, role: wedding_members[0]?.role ?? 'couple' })),
        )
        setBusiness(profileRes.profile?.business_name ?? null)
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [user])

  const isPlanner = business !== null

  // Plan del planner: cuántas bodas de cliente lleva y si tiene suscripción
  useEffect(() => {
    if (!isPlanner || !user) return
    let cancelled = false
    Promise.all([loadPlannerQuota(), loadSubscription(user.id)]).then(([q, s]) => {
      if (cancelled) return
      setQuota(q)
      setSubscription(s)
    })
    return () => {
      cancelled = true
    }
  }, [isPlanner, user, quotaVersion])
  const payment = usePaymentReturn(!!quota?.subscribed, () => setQuotaVersion((v) => v + 1))

  // El catálogo del planner, para elegir paquete al crear la boda de un cliente
  useEffect(() => {
    if (!isPlanner) return
    let cancelled = false
    fetchPackages().then((res) => {
      if (!cancelled) setPackages(res.packages.filter((p) => p.items.length > 0))
    })
    return () => {
      cancelled = true
    }
  }, [isPlanner])
  const clientWedding = isPlanner && forClient
  // Sin suscripción, el planner tiene una boda de cliente incluida
  const quotaReached = clientWedding && !!quota && !quota.can_add

  function openCreate() {
    setError(null)
    setForClient(true)
    setPackageId('')
    setShowCreate(true)
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    setError(null)
    if (eventDate && eventDate < todayISO()) return setError('La fecha de la boda no puede ser anterior a hoy.')
    setCreating(true)

    const { data, error } = await supabase
      .from('weddings')
      .insert({
        name,
        event_date: eventDate || null,
        guest_estimate: guestEstimate ? Number(guestEstimate) : null,
        planner_id: clientWedding ? user.id : null,
      })
      .select('id')
      .single()

    if (error) {
      setCreating(false)
      return setError(billingErrorMessage(error.message))
    }
    // El presupuesto es privado de la pareja: vive aparte de la boda
    if (!clientWedding && totalBudget) {
      const { error: budgetError } = await supabase
        .from('wedding_private')
        .update({ total_budget: Number(totalBudget) })
        .eq('wedding_id', data.id)
      if (budgetError) setError(budgetError.message)
    }
    if (clientWedding && packageId) {
      const err = await applyPackage(data.id, packageId)
      if (err) {
        // La boda ya existe: se abre igual y el paquete se puede aplicar desde Gastos
        setCreating(false)
        return navigate(`/weddings/${data.id}/gastos`)
      }
    }
    setCreating(false)
    // Recién creada: directo a su tablero. La de un cliente abre el link para invitar a la pareja.
    navigate(clientWedding ? `/weddings/${data.id}?invitar=1` : `/weddings/${data.id}`)
  }

  async function handleCreateProfile(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSavingProfile(true)
    const err = await createPlannerProfile(businessName)
    setSavingProfile(false)
    if (err) return setError(err)
    setBusiness(businessName.trim())
    setShowPlanner(false)
  }

  // Las bodas que organiza van a "Mis bodas"; la suya (si la tiene) aparte
  const clientWeddings = useMemo(() => weddings.filter((w) => w.role === 'planner'), [weddings])
  const ownWeddings = weddings.filter((w) => w.role !== 'planner')
  const plannerCount = clientWeddings.length
  const portfolio = isPlanner && plannerCount > 0
  const grid = portfolio ? ownWeddings : weddings
  // Otra boda suya el mismo día: solo se avisa (puede tener otro equipo o salón)
  const sameDay = clientWedding && eventDate ? clientWeddings.filter((w) => w.event_date === eventDate) : []

  return (
    <div className="weddings-page">
      <header className="app-header">
        <div className="top-bar">
          <span className="brand">Lazo</span>
          <AccountMenu />
        </div>
        <h1>{portfolio ? 'Mis bodas' : 'Tus bodas'}</h1>
        {isPlanner && (
          <p className="wedding-subline">
            <Briefcase size={14} aria-hidden /> {business}
            {plannerCount > 0 && ` · ${plannerCount} ${plannerCount === 1 ? 'boda organizas' : 'bodas organizas'}`}
            {/* Sin bodas de clientes (sin el resumen, que ya trae el botón), los paquetes siguen a la mano */}
            {!portfolio && (
              <Link to="/paquetes" className="subline-link">
                Tus paquetes →
              </Link>
            )}
          </p>
        )}
      </header>

      <main className="app-main">
        {loading && <p className="page-loading">Cargando...</p>}
        {error && !showCreate && !showPlanner && <p className="error">{error}</p>}
        {notice && (
          <p className="notice-bar" role="status">
            {notice}
            <button type="button" className="link" onClick={() => setNotice(null)}>
              Entendido
            </button>
          </p>
        )}
        <PaymentBanner state={payment.state} done="Tu suscripción ya está activa." onDismiss={payment.dismiss} />
        {isPlanner && quota && <PlannerPlan quota={quota} subscription={subscription} />}

        {!loading && weddings.length === 0 && (
          <section className="card empty-state">
            <div className="icon-bubble icon-gold">
              {isPlanner ? <Briefcase size={22} /> : <CalendarHeart size={22} />}
            </div>
            <h3>{isPlanner ? 'Crea la boda de tu primer cliente' : 'Empieza con tu boda'}</h3>
            <p className="card-caption">
              {isPlanner
                ? 'Registra tus servicios y lo que les cobras; después invitas a la pareja con un link.'
                : 'Con la fecha, los invitados y el presupuesto armamos tu tablero.'}
            </p>
            <button type="button" className="btn-icon" onClick={openCreate}>
              <Plus size={18} /> {isPlanner ? 'Nueva boda' : 'Crear mi boda'}
            </button>
            {isPlanner && (
              <Link to="/paquetes" className="card-link">
                {packages.length > 0 ? 'Ver tus paquetes →' : 'O arma primero tus paquetes →'}
              </Link>
            )}
          </section>
        )}

        {portfolio && <PlannerPortfolio weddings={clientWeddings} onNew={openCreate} />}
        {portfolio && grid.length > 0 && <h2 className="weddings-subhead">Tu boda</h2>}

        {grid.length > 0 && (
          <ul className="wedding-grid">
            {grid.map((w) => (
              <li key={w.id}>
                <Link to={`/weddings/${w.id}`} className="wedding-card">
                  <span className="wedding-card-name">{w.name}</span>
                  <span className="wedding-card-date">
                    {w.event_date ? formatLongDate(w.event_date) : 'Fecha por definir'}
                    {w.guest_estimate ? ` · ${w.guest_estimate} invitados` : ''}
                  </span>
                  <span className="wedding-card-days">
                    {countdownLabel(w.event_date)}
                    {w.role === 'planner' && <span className="badge badge-neutral">La organizas</span>}
                    {w.role === 'couple' && w.planner_id && <span className="badge badge-neutral">Con planner</span>}
                  </span>
                </Link>
              </li>
            ))}
            {!portfolio && (
              <li>
                <button type="button" className="wedding-card" onClick={openCreate}>
                  <Plus size={18} /> Nueva boda
                </button>
              </li>
            )}
          </ul>
        )}

        {!loading && !isPlanner && (
          <p className="planner-cta">
            ¿Eres wedding planner?{' '}
            <button
              type="button"
              className="link"
              onClick={() => {
                setError(null)
                setShowPlanner(true)
              }}
            >
              Organiza las bodas de tus clientes
            </button>
          </p>
        )}
      </main>

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Nueva boda">
        <form onSubmit={handleCreate} className="modal-form">
          <div className="modal-body">
            {error && <p className="error">{error}</p>}
            {isPlanner && (
              <div className="segmented" role="group" aria-label="¿De quién es la boda?">
                <button
                  type="button"
                  className={forClient ? 'active' : ''}
                  aria-pressed={forClient}
                  onClick={() => setForClient(true)}
                >
                  De un cliente
                </button>
                <button
                  type="button"
                  className={forClient ? '' : 'active'}
                  aria-pressed={!forClient}
                  onClick={() => setForClient(false)}
                >
                  La mía
                </button>
              </div>
            )}
            {quotaReached ? (
              <div className="subscribe-block">
                <p>
                  Tu plan gratis incluye {quota?.free_weddings} boda de cliente y ya la estás usando. Con la suscripción
                  organizas todas las bodas que quieras.
                </p>
                <p className="premium-price">
                  <strong>{plannerPriceLabel}</strong> · cancelas cuando quieras
                </p>
                <p className="field-hint">Sus bodas incluyen las plantillas Premium para la pareja.</p>
              </div>
            ) : (
              <div className="form-grid">
                <label className="span-2">
                  {clientWedding ? 'Nombre de la pareja' : 'Nombre'}
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ana & Luis" required />
                </label>
                <label>
                  Fecha de la boda
                  {/* Solo de hoy en adelante */}
                  <input
                    type="date"
                    min={todayISO()}
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                  />
                </label>
                <label>
                  Invitados estimados
                  <input
                    type="number"
                    min="0"
                    value={guestEstimate}
                    onChange={(e) => setGuestEstimate(e.target.value)}
                    placeholder="Opcional"
                  />
                </label>
                {sameDay.length > 0 && (
                  <p className="form-note warning-note span-2">
                    Ese día ya tienes {sameDay.length === 1 ? 'la boda de' : 'las bodas de'}{' '}
                    {sameDay.map((w) => w.name).join(', ')}. Puedes crearla igual; solo revisa equipo y salón.
                  </p>
                )}
                {clientWedding && packages.length > 0 && (
                  <label className="span-2">
                    Paquete
                    <select value={packageId} onChange={(e) => setPackageId(e.target.value)}>
                      <option value="">Sin paquete (cargo los servicios después)</option>
                      {packages.map((p) => {
                        const t = packageTotals(p.items, Number(guestEstimate) || 0)
                        return (
                          <option key={p.id} value={p.id}>
                            {p.name} · {p.items.length} {p.items.length === 1 ? 'servicio' : 'servicios'}
                            {!t.perGuest || Number(guestEstimate) > 0 ? ` · ${formatMoney(t.price, 'MXN')}` : ''}
                          </option>
                        )
                      })}
                    </select>
                  </label>
                )}
                {clientWedding ? (
                  <p className="form-note span-2">
                    Al crearla te damos el link para invitar a la pareja. Su presupuesto lo llevan ellos.
                  </p>
                ) : (
                  <label className="span-2">
                    Presupuesto de la pareja
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={totalBudget}
                      onChange={(e) => setTotalBudget(e.target.value)}
                      placeholder="Lo que planean gastar de su bolsa"
                    />
                  </label>
                )}
              </div>
            )}
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setShowCreate(false)}>
              Cancelar
            </button>
            {quotaReached ? (
              <button
                type="button"
                disabled={subscribing}
                onClick={async () => {
                  setError(null)
                  setSubscribing(true)
                  const err = await subscribePlanner('/weddings')
                  setSubscribing(false)
                  if (err) setError(err)
                }}
              >
                {subscribing ? 'Abriendo...' : 'Suscribirme'}
              </button>
            ) : (
              <button type="submit" disabled={creating}>
                {creating ? 'Creando...' : 'Crear boda'}
              </button>
            )}
          </footer>
        </form>
      </Modal>

      <Modal
        open={showPlanner}
        onClose={() => setShowPlanner(false)}
        title="Cuenta de wedding planner"
        subtitle="Crea las bodas de tus clientes e invítalos con un link"
      >
        <form onSubmit={handleCreateProfile} className="modal-form">
          <div className="modal-body">
            {error && <p className="error">{error}</p>}
            <ul className="planner-perks">
              <li>Registras tus servicios, lo que cobras y tu costo interno (solo tú lo ves).</li>
              <li>La pareja ve lo que le cobras y sus pagos, pero no puede cambiarlo.</li>
              <li>Su presupuesto, sus otros gastos y la luna de miel son privados, salvo lo que te compartan.</li>
              <li>Invitados y mesas los llevan juntos.</li>
            </ul>
            <label>
              Nombre de tu negocio
              <input
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Así te verán las parejas"
                required
                data-autofocus
              />
            </label>
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setShowPlanner(false)}>
              Cancelar
            </button>
            <button type="submit" disabled={savingProfile}>
              {savingProfile ? 'Guardando...' : 'Crear cuenta de planner'}
            </button>
          </footer>
        </form>
      </Modal>
    </div>
  )
}
