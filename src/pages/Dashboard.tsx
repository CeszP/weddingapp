import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import {
  Briefcase,
  CalendarClock,
  CalendarHeart,
  CircleCheck,
  Heart,
  PartyPopper,
  Inbox,
  Pencil,
  Plane,
  Plus,
  Receipt,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react'
import { belowMinimum } from '../lib/packages'
import { supabase } from '../lib/supabase'
import { daysUntil, formatDate, formatLongDate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { daysLabel, itemLink, loadUpcoming, urgency } from '../lib/upcoming'
import type { UpcomingRow } from '../lib/upcoming'
import Modal from '../components/Modal'
import DeleteWedding from '../components/DeleteWedding'
import { LocksCard } from '../components/Locks'
import type { WeddingContext } from './WeddingLayout'

type Totals = {
  cost: number
  coupleShare: number
  covered: number
  paidByCouple: number
  paidByThirdParty: number
  /** Lo que la pareja adelantó de la parte de terceros (y al revés) */
  coupleAdvance: number
  thirdAdvance: number
  pendingCouple: number
  pendingThirdParty: number
}

// Servicios del planner: lo contratado, cobrado y por cobrar (y su costo, solo para él)
type PlannerTotals = { items: number; contracted: number; collected: number; pending: number; cost: number | null }

export default function Dashboard() {
  const { wedding, access, reloadWedding, requests, live } = useOutletContext<WeddingContext>()
  const pendingRequests = requests.filter((r) => r.status === 'pending').length
  const planner = access.role === 'planner'
  const [totals, setTotals] = useState<Totals | null>(null)
  const [guests, setGuests] = useState<GuestStats | null>(null)
  const [upcoming, setUpcoming] = useState<UpcomingRow[]>([])
  const [itemCount, setItemCount] = useState(0)
  const [trip, setTrip] = useState<TripStats | null>(null)
  const [plannerTotals, setPlannerTotals] = useState<PlannerTotals | null>(null)
  const [sharedBudget, setSharedBudget] = useState<number | null>(null)
  // Servicios por invitado cuyo proveedor pide más invitados de los que hay
  const [underMin, setUnderMin] = useState<{ concept: string; min: number }[]>([])
  const [editingBudget, setEditingBudget] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [{ data, error }, upcomingRes, groupsRes, itemsRes, costsRes, budgetRes] = await Promise.all([
        supabase
          .from('item_totals')
          .select('id, total, couple_share, covered, paid, paid_by_couple, paid_by_third_party, scope')
          .eq('wedding_id', wedding.id),
        loadUpcoming(wedding),
        supabase.from('guest_groups').select('passes, attending_count, rsvp_status').eq('wedding_id', wedding.id),
        supabase
          .from('budget_items')
          .select('id, concept, owner, pricing_model, min_guests, scope')
          .eq('wedding_id', wedding.id),
        planner
          ? supabase.from('planner_item_costs').select('item_id, internal_cost').eq('wedding_id', wedding.id)
          : Promise.resolve({ data: [], error: null }),
        planner ? supabase.rpc('shared_budget', { w: wedding.id }) : Promise.resolve({ data: null, error: null }),
      ])
      if (cancelled) return

      const firstError = error ?? groupsRes.error ?? itemsRes.error ?? costsRes.error ?? budgetRes.error
      if (firstError || upcomingRes.error) {
        setError(firstError?.message ?? upcomingRes.error ?? null)
        return
      }
      setSharedBudget(budgetRes.data ?? null)
      setUnderMin(
        (itemsRes.data ?? [])
          .filter(
            (i) =>
              i.scope === 'wedding' &&
              i.pricing_model === 'per_guest' &&
              belowMinimum(wedding.guest_estimate, i.min_guests),
          )
          .map((i) => ({ concept: i.concept, min: i.min_guests ?? 0 })),
      )

      const itemById = new Map((itemsRes.data ?? []).map((i) => [i.id, i]))
      const costById = new Map((costsRes.data ?? []).map((c) => [c.item_id, c.internal_cost]))
      const plannerRows = (data ?? []).filter(
        (r) => r.scope !== 'honeymoon' && itemById.get(r.id ?? '')?.owner === 'planner',
      )
      let cost: number | null = null
      for (const r of plannerRows) {
        const unit = costById.get(r.id ?? '')
        if (unit == null) continue
        const item = itemById.get(r.id ?? '')
        const perGuest = item?.pricing_model === 'per_guest'
        cost = (cost ?? 0) + (perGuest ? unit * (wedding.guest_estimate ?? 0) : unit)
      }
      setPlannerTotals({
        items: plannerRows.length,
        contracted: plannerRows.reduce((s, r) => s + (r.total ?? 0), 0),
        collected: plannerRows.reduce((s, r) => s + (r.paid ?? 0), 0),
        pending: plannerRows.reduce((s, r) => s + Math.max((r.total ?? 0) - (r.paid ?? 0), 0), 0),
        cost,
      })
      // La luna de miel es un presupuesto aparte: no entra en los números de la boda
      const weddingRows = (data ?? []).filter((r) => r.scope !== 'honeymoon')
      const tripRows = (data ?? []).filter((r) => r.scope === 'honeymoon')
      setTrip({
        items: tripRows.length,
        committed: tripRows.reduce((s, r) => s + (r.couple_share ?? 0), 0),
        paid: tripRows.reduce((s, r) => s + (r.paid_by_couple ?? 0), 0),
      })
      setUpcoming(upcomingRes.rows)
      setItemCount(weddingRows.length)
      setGuests(
        (groupsRes.data ?? []).reduce<GuestStats>(
          (acc, g) => {
            acc.passes += g.passes
            if (g.rsvp_status === 'pending') acc.waiting += g.passes
            else {
              acc.confirmed += g.attending_count
              acc.declined += g.passes - g.attending_count
            }
            return acc
          },
          { passes: 0, confirmed: 0, declined: 0, waiting: 0 },
        ),
      )

      const sums = weddingRows.reduce<Totals>(
        (acc, row) => {
          const coupleShare = row.couple_share ?? 0
          const covered = row.covered ?? 0
          const paidByCouple = row.paid_by_couple ?? 0
          const paidByThirdParty = row.paid_by_third_party ?? 0
          // Si uno pagó de más en un gasto (p. ej. la pareja apartó la misa que cubren los padrinos),
          // ese adelanto se descuenta de lo que le falta al otro en ese mismo gasto
          const coupleAdvance = Math.max(paidByCouple - coupleShare, 0)
          const thirdAdvance = Math.max(paidByThirdParty - covered, 0)
          return {
            cost: acc.cost + (row.total ?? 0),
            coupleShare: acc.coupleShare + coupleShare,
            covered: acc.covered + covered,
            paidByCouple: acc.paidByCouple + paidByCouple,
            paidByThirdParty: acc.paidByThirdParty + paidByThirdParty,
            coupleAdvance: acc.coupleAdvance + Math.min(coupleAdvance, Math.max(covered - paidByThirdParty, 0)),
            thirdAdvance: acc.thirdAdvance + Math.min(thirdAdvance, Math.max(coupleShare - paidByCouple, 0)),
            // Pendiente se suma gasto por gasto: si un gasto quedó sobrepagado,
            // ese sobrante no debe tapar lo que falta pagar de otro gasto.
            pendingCouple: acc.pendingCouple + Math.max(coupleShare - paidByCouple - thirdAdvance, 0),
            pendingThirdParty: acc.pendingThirdParty + Math.max(covered - paidByThirdParty - coupleAdvance, 0),
          }
        },
        {
          cost: 0,
          coupleShare: 0,
          covered: 0,
          paidByCouple: 0,
          paidByThirdParty: 0,
          coupleAdvance: 0,
          thirdAdvance: 0,
          pendingCouple: 0,
          pendingThirdParty: 0,
        },
      )
      setTotals(sums)
    }
    load()

    // En vivo: cuando una familia confirma se actualiza la tarjeta de invitados.
    // Al regresar a la pestaña se vuelve a leer todo (la otra persona pudo registrar gastos o pagos).
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(load, 300)
    }
    // Con base en pases o confirmados, la base ya recalculó los invitados: se vuelve a leer la boda
    // (eso vuelve a disparar esta carga con los totales nuevos)
    const onGuests = () => {
      if (wedding.guest_basis === 'estimate') refresh()
      else {
        clearTimeout(timer)
        timer = setTimeout(reloadWedding, 300)
      }
    }
    const channel = supabase
      .channel(`dashboard-${wedding.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'guest_groups', filter: `wedding_id=eq.${wedding.id}` },
        onGuests,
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
  }, [wedding, planner, live])

  if (error) return <p className="error">{error}</p>
  if (!totals) return <p className="page-loading">Calculando...</p>

  const currency = wedding.currency
  const money = (n: number) => formatMoney(n, currency)
  const budget = wedding.total_budget ?? 0
  const hasBudget = budget > 0
  const margin = budget - totals.coupleShare
  const overBudget = margin < 0
  const days = wedding.event_date ? daysUntil(wedding.event_date) : null
  const next = upcoming[0] // ya vienen ordenados por fecha: el primero es el más urgente

  async function applyBasis(basis: GuestBasis, manual?: number) {
    const { error } = await supabase.rpc('set_guest_basis', { w: wedding.id, basis, manual })
    if (error) setError(error.message)
    else reloadWedding() // la boda nueva vuelve a disparar la carga: los totales se recalculan
  }

  return (
    <div className="dash">
      {days !== null && wedding.event_date && (
        <section className="countdown">
          <div className="icon-bubble icon-gold">
            {days > 0 ? <CalendarHeart size={22} /> : <PartyPopper size={22} />}
          </div>
          <div>
            <p className="countdown-title">
              {days > 1 && `Faltan ${days} días`}
              {days === 1 && '¡Mañana es el gran día!'}
              {days === 0 && '¡Hoy es el gran día!'}
              {days < 0 && '¡Felicidades!'}
            </p>
            <p className="countdown-sub">
              {formatLongDate(wedding.event_date)}
              {wedding.guest_estimate ? ` · ${wedding.guest_estimate} invitados estimados` : ''}
            </p>
          </div>
        </section>
      )}

      {pendingRequests > 0 && (
        <Link to={`/weddings/${wedding.id}/solicitudes`} className="card requests-alert">
          <div className="icon-bubble icon-gold">
            <Inbox size={20} />
          </div>
          <div>
            <h3>
              {pendingRequests} {pendingRequests === 1 ? 'solicitud' : 'solicitudes'}{' '}
              {planner ? 'por revisar' : 'esperando respuesta'}
            </h3>
            <p className="card-caption">
              {planner ? 'La pareja te pidió cambios' : `${access.plannerName ?? 'Su planner'} aún no responde`}
            </p>
          </div>
          <span className="card-link">Ver →</span>
        </Link>
      )}

      {next && (
        <NextPayment next={next} total={upcoming.length} weddingId={wedding.id} money={money} collecting={planner} />
      )}

      {planner && plannerTotals && (
        <>
          <h2 className="section-title">Dinero</h2>
          <PlannerCard totals={plannerTotals} weddingId={wedding.id} money={money} asPlanner />
          {sharedBudget !== null && (
            <section className="card">
              <header className="card-head">
                <div className="icon-bubble icon-gold">
                  <Wallet size={20} />
                </div>
                <div>
                  <h3>Presupuesto de la pareja</h3>
                  <p className="card-caption">Te lo compartieron para planear juntos</p>
                </div>
                <strong className="card-figure">{money(sharedBudget)}</strong>
              </header>
              <Meter
                value={plannerTotals.contracted}
                max={sharedBudget}
                tone={plannerTotals.contracted > sharedBudget ? 'danger' : 'couple'}
              />
              <div className="card-foot">
                <span>
                  Tus servicios ocupan <strong>{money(plannerTotals.contracted)}</strong>
                  {sharedBudget > 0 && ` (${Math.round((plannerTotals.contracted / sharedBudget) * 100)}%)`}
                </span>
              </div>
            </section>
          )}
        </>
      )}

      {!planner && (
        <>
          <h2 className="section-title">Dinero</h2>
          <section className="card">
            <header className="card-head">
              <div className="icon-bubble icon-gold">
                <Wallet size={20} />
              </div>
              <div>
                <h3>Presupuesto de la pareja</h3>
                <p className="card-caption">
                  {access.plannerName
                    ? wedding.share_budget
                      ? `Lo que planearon gastar · compartido con ${access.plannerName}`
                      : 'Lo que planearon gastar · privado'
                    : 'Lo que planearon gastar de su bolsa'}
                </p>
              </div>
              {hasBudget && <strong className="card-figure">{money(budget)}</strong>}
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEditingBudget(true)}
                aria-label="Editar presupuesto"
                title="Editar presupuesto"
              >
                <Pencil size={16} />
              </button>
            </header>
            {hasBudget ? (
              <>
                <Meter value={totals.coupleShare} max={budget} tone={overBudget ? 'danger' : 'couple'} />
                <div className="card-foot">
                  <span>
                    Les toca <strong>{money(totals.coupleShare)}</strong>
                    {` (${Math.round((totals.coupleShare / budget) * 100)}%)`}
                  </span>
                  <span className={`status ${overBudget ? 'status-danger' : 'status-ok'}`}>
                    {overBudget ? <TriangleAlert size={16} /> : <CircleCheck size={16} />}
                    {overBudget ? `Se pasan por ${money(-margin)}` : `Margen: ${money(margin)}`}
                  </span>
                </div>
              </>
            ) : (
              <div className="card-foot">
                <span>
                  Les toca <strong>{money(totals.coupleShare)}</strong>. Definan cuánto quieren gastar para ver su
                  margen.
                </span>
                <button type="button" className="link card-link" onClick={() => setEditingBudget(true)}>
                  Definir presupuesto →
                </button>
              </div>
            )}
          </section>

          {itemCount === 0 ? (
            <section className="card empty-state">
              <div className="icon-bubble icon-couple">
                <Receipt size={22} />
              </div>
              <h3>Agrega tu primer gasto</h3>
              <p className="card-caption">
                Con cada gasto (salón, misa, música...) aquí verás cuánto les toca, cuánto llevan pagado y lo que falta.
              </p>
              <Link to={`/weddings/${wedding.id}/gastos?nuevo=1`} className="button-link btn-icon">
                <Plus size={18} /> Agregar gasto
              </Link>
            </section>
          ) : (
            <>
              {/* Sin terceros, su tarjeta solo mostraría ceros: la pareja ocupa toda la fila */}
              <div className="dash-row">
                <PayerCard
                  icon={<Heart size={20} />}
                  tone="couple"
                  title="La pareja"
                  caption="Su parte de los gastos"
                  pending={totals.pendingCouple}
                  paid={totals.paidByCouple - totals.coupleAdvance + totals.thirdAdvance}
                  share={totals.coupleShare}
                  advance={totals.thirdAdvance > 0 ? `Terceros adelantaron ${money(totals.thirdAdvance)}` : undefined}
                  money={money}
                />
                {totals.covered > 0 && (
                  <PayerCard
                    icon={<Users size={20} />}
                    tone="third"
                    title="Terceros"
                    caption="Lo que prometieron padrinos y familia"
                    pending={totals.pendingThirdParty}
                    paid={totals.paidByThirdParty - totals.thirdAdvance + totals.coupleAdvance}
                    share={totals.covered}
                    advance={totals.coupleAdvance > 0 ? `La pareja adelantó ${money(totals.coupleAdvance)}` : undefined}
                    money={money}
                  />
                )}
              </div>

              <section className="card">
                <header className="card-head">
                  <div className="icon-bubble icon-neutral">
                    <Receipt size={20} />
                  </div>
                  <div>
                    <h3>Costo total de la boda</h3>
                    <p className="card-caption">Todos los gastos, sin importar quién los paga</p>
                  </div>
                  <strong className="card-figure">{money(totals.cost)}</strong>
                </header>
                {totals.cost > 0 && (
                  <>
                    <div className="split-bar" role="img" aria-label="Reparto del costo total entre pareja y terceros">
                      {totals.coupleShare > 0 && (
                        <div
                          className="split-couple"
                          style={{ flexGrow: totals.coupleShare }}
                          title={`Pareja: ${money(totals.coupleShare)}`}
                        />
                      )}
                      {totals.covered > 0 && (
                        <div
                          className="split-third"
                          style={{ flexGrow: totals.covered }}
                          title={`Terceros: ${money(totals.covered)}`}
                        />
                      )}
                    </div>
                    <div className="legend">
                      <span>
                        <i className="swatch swatch-couple" /> Pareja <strong>{money(totals.coupleShare)}</strong>
                      </span>
                      <span>
                        <i className="swatch swatch-third" /> Terceros <strong>{money(totals.covered)}</strong>
                      </span>
                    </div>
                  </>
                )}
              </section>
            </>
          )}

          {access.plannerName && plannerTotals && plannerTotals.items > 0 && (
            <PlannerCard totals={plannerTotals} weddingId={wedding.id} money={money} plannerName={access.plannerName} />
          )}
        </>
      )}

      {((guests && (guests.passes > 0 || access.canManage)) || wedding.planner_id) && (
        <h2 className="section-title">{wedding.planner_id ? 'Invitados y cierres' : 'Invitados'}</h2>
      )}
      {guests && (guests.passes > 0 || access.canManage) && (
        <GuestsCard
          guests={guests}
          estimate={wedding.guest_estimate}
          basis={wedding.guest_basis as GuestBasis}
          manual={wedding.guest_manual}
          weddingId={wedding.id}
          onBasisChange={access.canManage ? applyBasis : undefined}
        />
      )}
      {underMin.length > 0 && (
        <p className="form-note warning-note min-guests-note">
          {underMin.length === 1
            ? `${underMin[0].concept} pide mínimo ${underMin[0].min} invitados y hoy cuentan ${wedding.guest_estimate ?? 0}.`
            : `Hoy cuentan ${wedding.guest_estimate ?? 0} invitados y no alcanzan el mínimo de: ${underMin.map((u) => `${u.concept} (${u.min})`).join(', ')}.`}{' '}
          Revisen con el proveedor.
        </p>
      )}

      <LocksCard />

      {!planner && trip && <h2 className="section-title">Luna de miel</h2>}
      {!planner && trip && <HoneymoonCard trip={trip} wedding={wedding} money={money} />}

      <Modal open={editingBudget} onClose={() => setEditingBudget(false)} title="Presupuesto de la pareja">
        <BudgetForm
          wedding={wedding}
          plannerName={access.plannerName}
          onCancel={() => setEditingBudget(false)}
          onSaved={() => {
            setEditingBudget(false)
            reloadWedding()
          }}
        />
      </Modal>

      <DeleteWedding wedding={wedding} access={access} />
    </div>
  )
}

type TripStats = { items: number; committed: number; paid: number }

// Resumen del viaje: presupuesto aparte, con link a su pestaña
function HoneymoonCard(props: { trip: TripStats; wedding: WeddingContext['wedding']; money: (n: number) => string }) {
  const { trip, wedding, money } = props
  const budget = wedding.honeymoon_budget ?? 0
  const link = `/weddings/${wedding.id}/luna-de-miel`
  const planned = trip.items > 0 || budget > 0 || wedding.honeymoon_destination

  return (
    <section className="card">
      <header className="card-head">
        <div className="icon-bubble icon-gold">
          <Plane size={20} />
        </div>
        <div>
          <h3>Luna de miel</h3>
          <p className="card-caption">
            {[wedding.honeymoon_destination, wedding.honeymoon_start && formatDate(wedding.honeymoon_start)]
              .filter(Boolean)
              .join(' · ') || 'Presupuesto aparte de la boda'}
          </p>
        </div>
        {budget > 0 && <strong className="card-figure">{money(budget)}</strong>}
      </header>
      {planned ? (
        <>
          {budget > 0 && (
            <Meter value={trip.committed} max={budget} tone={trip.committed > budget ? 'danger' : 'couple'} />
          )}
          <div className="card-foot">
            <span>
              Comprometido <strong>{money(trip.committed)}</strong> · Pagado <strong>{money(trip.paid)}</strong>
            </span>
            <Link to={link} className="card-link">
              Ver luna de miel →
            </Link>
          </div>
        </>
      ) : (
        <div className="card-foot">
          <span>Aún no hay nada del viaje.</span>
          <Link to={link} className="card-link">
            Empezar a planearla →
          </Link>
        </div>
      )}
    </section>
  )
}

type GuestStats = { passes: number; confirmed: number; declined: number; waiting: number }

type GuestBasis = 'estimate' | 'passes' | 'confirmed'

function GuestsCard(props: {
  guests: GuestStats
  estimate: number | null
  basis: GuestBasis
  manual: number | null
  weddingId: string
  /** Solo quien organiza cambia con cuántos invitados se calcula */
  onBasisChange?: (basis: GuestBasis, manual?: number) => Promise<void>
}) {
  const { guests, estimate, basis, manual, weddingId, onBasisChange } = props
  const [editing, setEditing] = useState(false)
  const [typed, setTyped] = useState('')
  const [saving, setSaving] = useState(false)
  // La base elegida se queda fija: con pases o confirmados el número se actualiza solo
  const options: { basis: GuestBasis; label: string; n: number | null }[] = [
    { basis: 'estimate', label: 'Mi estimado', n: manual },
    { basis: 'passes', label: 'Pases', n: guests.passes },
    { basis: 'confirmed', label: 'Confirmados', n: guests.confirmed },
  ]

  async function choose(b: GuestBasis, n?: number) {
    if (!onBasisChange) return
    setSaving(true)
    await onBasisChange(b, n)
    setSaving(false)
    setEditing(false)
  }

  function saveManual(e: FormEvent) {
    e.preventDefault()
    const n = Math.floor(Number(typed))
    if (typed.trim() === '' || !Number.isFinite(n) || n < 0) return
    choose('estimate', n)
  }

  return (
    <section className="card">
      <header className="card-head">
        <div className="icon-bubble icon-third">
          <Users size={20} />
        </div>
        <div>
          <h3>Invitados</h3>
          <p className="card-caption">Confirmaciones de las familias</p>
        </div>
        {guests.passes > 0 && (
          <strong className="card-figure">
            {guests.confirmed} <span className="card-figure-of">de {guests.passes}</span>
          </strong>
        )}
      </header>
      {guests.passes > 0 && <Meter value={guests.confirmed} max={guests.passes} tone="third" />}
      <div className="card-foot">
        {guests.passes > 0 ? (
          <span>
            Van <strong>{guests.confirmed}</strong> · No van <strong>{guests.declined}</strong> · Sin respuesta{' '}
            <strong>{guests.waiting}</strong>
          </span>
        ) : (
          <span>Aún no agregan familias.</span>
        )}
        <Link to={`/weddings/${weddingId}/invitados`} className="card-link">
          Ver invitados →
        </Link>
      </div>
      {onBasisChange && (
        <div className="estimate-box">
          <p>
            Los gastos por invitado se calculan con <strong>{estimate ?? 0}</strong> invitados
            {basis === 'passes' && ', y se actualiza solo al cambiar los pases'}
            {basis === 'confirmed' && ', y se actualiza solo cuando confirman'}.
          </p>
          <div className="segmented" role="group" aria-label="Con cuántos invitados se calcula">
            {options.map((o) => (
              <button
                key={o.basis}
                type="button"
                className={basis === o.basis ? 'active' : ''}
                aria-pressed={basis === o.basis}
                disabled={saving}
                onClick={() => {
                  if (o.basis === 'estimate' && manual == null) {
                    setTyped(estimate ? String(estimate) : '')
                    setEditing(true)
                  } else if (basis !== o.basis) choose(o.basis)
                }}
              >
                {o.label}
                <span className="segmented-count">{o.n ?? '—'}</span>
              </button>
            ))}
          </div>
          {editing ? (
            <form className="estimate-edit" onSubmit={saveManual}>
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                aria-label="Invitados estimados"
                autoFocus
              />
              <button type="submit" disabled={saving || typed.trim() === ''}>
                Guardar
              </button>
              <button type="button" className="secondary" onClick={() => setEditing(false)}>
                Cancelar
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="link"
              onClick={() => {
                setTyped(manual != null ? String(manual) : '')
                setEditing(true)
              }}
            >
              <Pencil size={14} aria-hidden /> Cambiar mi estimado
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function NextPayment(props: {
  next: UpcomingRow
  total: number
  weddingId: string
  money: (n: number) => string
  /** Planner: los pagos de la pareja son sus cobros */
  collecting?: boolean
}) {
  const { next, total, weddingId, money, collecting } = props
  const days = daysUntil(next.due)
  const status = urgency(days)

  return (
    <section className={`card next-payment ${status}`}>
      <header className="card-head">
        <div className="icon-bubble icon-status">
          <CalendarClock size={20} />
        </div>
        <div>
          <h3>
            {collecting
              ? status === 'overdue'
                ? 'Cobro vencido'
                : 'Próximo cobro'
              : status === 'overdue'
                ? 'Pago vencido'
                : 'Próximo pago'}
          </h3>
          <p className="card-caption">
            <Link to={itemLink(weddingId, next)} className="next-concept">
              {next.concept}
            </Link>
            <span className={`badge ${next.payerType === 'couple' ? 'badge-couple' : 'badge-third-party'}`}>
              {next.payerType === 'couple' ? 'Pareja' : (next.payerName ?? 'Tercero')}
            </span>
            {next.honeymoon && (
              <span className="badge badge-neutral">
                <Plane size={12} aria-hidden /> Luna de miel
              </span>
            )}
          </p>
        </div>
        <strong className="card-figure">{money(next.amount)}</strong>
      </header>
      <div className="card-foot">
        <span>
          {formatDate(next.due)} · <strong>{daysLabel(days)}</strong>
        </span>
        <Link to={`/weddings/${weddingId}/vencimientos`} className="card-link">
          {total > 1 ? `Ver los ${total} vencimientos →` : 'Ver vencimientos →'}
        </Link>
      </div>
    </section>
  )
}

function Meter({ value, max, tone }: { value: number; max: number; tone: 'couple' | 'third' | 'danger' }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0
  return (
    <div className="progress">
      <div className={`progress-fill fill-${tone}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

function PayerCard(props: {
  icon: ReactNode
  tone: 'couple' | 'third'
  title: string
  caption: string
  pending: number
  paid: number
  share: number
  /** Parte de lo pagado que puso el otro (p. ej. "La pareja adelantó $1,000") */
  advance?: string
  money: (n: number) => string
}) {
  const { icon, tone, title, caption, pending, paid, share, advance, money } = props
  return (
    <section className="card">
      <header className="card-head">
        <div className={`icon-bubble icon-${tone}`}>{icon}</div>
        <div>
          <h3>{title}</h3>
          <p className="card-caption">{caption}</p>
        </div>
      </header>
      <div>
        <span className="card-label">Pendiente</span>
        <strong className="card-big">{money(pending)}</strong>
      </div>
      <Meter value={paid} max={share} tone={tone} />
      <div className="card-foot">
        <span>
          Pagado <strong>{money(paid)}</strong> de {money(share)}
          {advance && <small className="payer-advance">{advance}</small>}
        </span>
        {share > 0 && pending === 0 && (
          <span className="status status-ok">
            <CircleCheck size={16} /> Al corriente
          </span>
        )}
      </div>
    </section>
  )
}

// Planner: sus servicios con lo cobrado y su margen. Pareja: lo contratado con su planner.
function PlannerCard(props: {
  totals: PlannerTotals
  weddingId: string
  money: (n: number) => string
  asPlanner?: boolean
  plannerName?: string
}) {
  const { totals, weddingId, money, asPlanner, plannerName } = props
  const link = `/weddings/${weddingId}/gastos`

  if (asPlanner && totals.items === 0) {
    return (
      <section className="card empty-state">
        <div className="icon-bubble icon-gold">
          <Briefcase size={22} />
        </div>
        <h3>Agrega tus servicios</h3>
        <p className="card-caption">
          Registra lo que le cobras a la pareja (paquete, coordinación, decoración...) y sus pagos. Aquí verás lo
          cobrado, lo que falta y tu margen.
        </p>
        <Link to={`${link}?nuevo=1`} className="button-link btn-icon">
          <Plus size={18} /> Agregar servicio
        </Link>
      </section>
    )
  }

  return (
    <section className="card">
      <header className="card-head">
        <div className="icon-bubble icon-gold">
          <Briefcase size={20} />
        </div>
        <div>
          <h3>{asPlanner ? 'Tus servicios' : `Con ${plannerName}`}</h3>
          <p className="card-caption">
            {asPlanner ? 'Lo que le cobras a la pareja' : 'Lo contratado con su wedding planner'}
          </p>
        </div>
        <strong className="card-figure">{money(totals.contracted)}</strong>
      </header>
      <Meter value={totals.collected} max={totals.contracted} tone="couple" />
      <div className="card-foot">
        <span>
          {asPlanner ? 'Cobrado' : 'Pagado'} <strong>{money(totals.collected)}</strong> ·{' '}
          {asPlanner ? 'Por cobrar' : 'Pendiente'} <strong>{money(totals.pending)}</strong>
        </span>
        <Link to={link} className="card-link">
          {asPlanner ? 'Ver servicios →' : 'Ver detalle →'}
        </Link>
      </div>
      {asPlanner && totals.cost !== null && (
        <div className="private-row" title="Solo tú lo ves">
          <span>
            Tu costo <strong>{money(totals.cost)}</strong>
          </span>
          <span className={`status ${totals.contracted - totals.cost < 0 ? 'status-danger' : 'status-ok'}`}>
            Margen {money(totals.contracted - totals.cost)}
            {totals.contracted > 0 &&
              ` (${Math.round(((totals.contracted - totals.cost) / totals.contracted) * 100)}%)`}
          </span>
        </div>
      )}
    </section>
  )
}

// Presupuesto de la pareja (privado). Con planner, deciden si él puede verlo.
function BudgetForm(props: {
  wedding: WeddingContext['wedding']
  plannerName: string | null
  onCancel: () => void
  onSaved: () => void
}) {
  const { wedding, plannerName, onCancel, onSaved } = props
  const [amount, setAmount] = useState(wedding.total_budget?.toString() ?? '')
  const [share, setShare] = useState(wedding.share_budget)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const { error } = await supabase
      .from('wedding_private')
      .update({ total_budget: amount ? Number(amount) : null, share_budget: share })
      .eq('wedding_id', wedding.id)
    setSaving(false)
    if (error) setError(error.message)
    else onSaved()
  }

  return (
    <form onSubmit={save} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        <label>
          ¿Cuánto planean gastar de su bolsa?
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Sin contar lo que cubren padrinos o familia"
            data-autofocus
          />
        </label>
        {plannerName && (
          <div className="check-row">
            <input
              id="share-budget"
              type="checkbox"
              checked={share}
              onChange={(e) => setShare(e.target.checked)}
              aria-describedby="share-budget-hint"
            />
            <div>
              <label htmlFor="share-budget">Compartir el presupuesto con {plannerName}</label>
              <small id="share-budget-hint">Verá la cifra y cuánto ocupan sus servicios; no ve sus otros gastos.</small>
            </div>
          </div>
        )}
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </footer>
    </form>
  )
}
