import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import {
  CalendarClock,
  CalendarHeart,
  CircleCheck,
  Heart,
  PartyPopper,
  Plane,
  Plus,
  Receipt,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { daysUntil, formatDate, formatLongDate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { daysLabel, itemLink, loadUpcoming, urgency } from '../lib/upcoming'
import type { UpcomingRow } from '../lib/upcoming'
import type { WeddingContext } from './WeddingLayout'


type Totals = {
  cost: number
  coupleShare: number
  covered: number
  paidByCouple: number
  paidByThirdParty: number
  pendingCouple: number
  pendingThirdParty: number
}

export default function Dashboard() {
  const { wedding, reloadWedding } = useOutletContext<WeddingContext>()
  const [totals, setTotals] = useState<Totals | null>(null)
  const [guests, setGuests] = useState<GuestStats | null>(null)
  const [upcoming, setUpcoming] = useState<UpcomingRow[]>([])
  const [itemCount, setItemCount] = useState(0)
  const [trip, setTrip] = useState<TripStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [{ data, error }, upcomingRes, groupsRes] = await Promise.all([
        supabase
          .from('item_totals')
          .select('total, couple_share, covered, paid_by_couple, paid_by_third_party, scope')
          .eq('wedding_id', wedding.id),
        loadUpcoming(wedding),
        supabase.from('guest_groups').select('passes, attending_count, rsvp_status').eq('wedding_id', wedding.id),
      ])
      if (cancelled) return

      if (error || upcomingRes.error || groupsRes.error) {
        setError(error?.message ?? upcomingRes.error ?? groupsRes.error?.message ?? null)
        return
      }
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
          return {
            cost: acc.cost + (row.total ?? 0),
            coupleShare: acc.coupleShare + coupleShare,
            covered: acc.covered + covered,
            paidByCouple: acc.paidByCouple + paidByCouple,
            paidByThirdParty: acc.paidByThirdParty + paidByThirdParty,
            // Pendiente se suma gasto por gasto: si un gasto quedó sobrepagado,
            // ese sobrante no debe tapar lo que falta pagar de otro gasto.
            pendingCouple: acc.pendingCouple + Math.max(coupleShare - paidByCouple, 0),
            pendingThirdParty: acc.pendingThirdParty + Math.max(covered - paidByThirdParty, 0),
          }
        },
        { cost: 0, coupleShare: 0, covered: 0, paidByCouple: 0, paidByThirdParty: 0, pendingCouple: 0, pendingThirdParty: 0 },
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
    const channel = supabase
      .channel(`dashboard-${wedding.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'guest_groups', filter: `wedding_id=eq.${wedding.id}` },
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
  }, [wedding])

  if (error) return <p className="error">{error}</p>
  if (!totals) return <p className="page-loading">Calculando...</p>

  const currency = wedding.currency
  const money = (n: number) => formatMoney(n, currency)
  const budget = wedding.total_budget ?? 0
  const margin = budget - totals.coupleShare
  const overBudget = margin < 0
  const days = wedding.event_date ? daysUntil(wedding.event_date) : null
  const next = upcoming[0] // ya vienen ordenados por fecha: el primero es el más urgente

  async function applyEstimate(n: number) {
    const { error } = await supabase.from('weddings').update({ guest_estimate: n }).eq('id', wedding.id)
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

      {next && <NextPayment next={next} total={upcoming.length} weddingId={wedding.id} money={money} />}

      <section className="card">
        <header className="card-head">
          <div className="icon-bubble icon-gold">
            <Wallet size={20} />
          </div>
          <div>
            <h3>Presupuesto de la pareja</h3>
            <p className="card-caption">Lo que planearon gastar de su bolsa</p>
          </div>
          <strong className="card-figure">{money(budget)}</strong>
        </header>
        <Meter value={totals.coupleShare} max={budget} tone={overBudget ? 'danger' : 'couple'} />
        <div className="card-foot">
          <span>
            Les toca <strong>{money(totals.coupleShare)}</strong>
            {budget > 0 && ` (${Math.round((totals.coupleShare / budget) * 100)}%)`}
          </span>
          <span className={`status ${overBudget ? 'status-danger' : 'status-ok'}`}>
            {overBudget ? <TriangleAlert size={16} /> : <CircleCheck size={16} />}
            {overBudget ? `Se pasan por ${money(-margin)}` : `Margen: ${money(margin)}`}
          </span>
        </div>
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
          paid={totals.paidByCouple}
          share={totals.coupleShare}
          money={money}
        />
        {totals.covered > 0 && (
          <PayerCard
            icon={<Users size={20} />}
            tone="third"
            title="Terceros"
            caption="Lo que prometieron padrinos y familia"
            pending={totals.pendingThirdParty}
            paid={totals.paidByThirdParty}
            share={totals.covered}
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

      {guests && guests.passes > 0 && (
        <GuestsCard guests={guests} estimate={wedding.guest_estimate} weddingId={wedding.id} onEstimateChange={applyEstimate} />
      )}

      {trip && <HoneymoonCard trip={trip} wedding={wedding} money={money} />}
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

function GuestsCard(props: {
  guests: GuestStats
  estimate: number | null
  weddingId: string
  onEstimateChange: (n: number) => void
}) {
  const { guests, estimate, weddingId, onEstimateChange } = props
  // La pareja decide con qué número se calculan los gastos por invitado
  const options = [
    { n: guests.confirmed, label: 'confirmados' },
    { n: guests.passes, label: 'pases' },
  ].filter((o) => o.n > 0 && o.n !== estimate)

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
        <strong className="card-figure">
          {guests.confirmed} <span className="card-figure-of">de {guests.passes}</span>
        </strong>
      </header>
      <Meter value={guests.confirmed} max={guests.passes} tone="third" />
      <div className="card-foot">
        <span>
          Van <strong>{guests.confirmed}</strong> · No van <strong>{guests.declined}</strong> · Sin respuesta{' '}
          <strong>{guests.waiting}</strong>
        </span>
        <Link to={`/weddings/${weddingId}/invitados`} className="card-link">
          Ver invitados →
        </Link>
      </div>
      {options.length > 0 && (
        <div className="estimate-row">
          <span>
            Los gastos por invitado se calculan con <strong>{estimate ?? 0}</strong> invitados.
          </span>
          <div className="inline-actions">
            {options.map((o) => (
              <button key={o.label} type="button" className="secondary" onClick={() => onEstimateChange(o.n)}>
                Usar {o.n} {o.label}
              </button>
            ))}
          </div>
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
}) {
  const { next, total, weddingId, money } = props
  const days = daysUntil(next.due)
  const status = urgency(days)

  return (
    <section className={`card next-payment ${status}`}>
      <header className="card-head">
        <div className="icon-bubble icon-status">
          <CalendarClock size={20} />
        </div>
        <div>
          <h3>{status === 'overdue' ? 'Pago vencido' : 'Próximo pago'}</h3>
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
  money: (n: number) => string
}) {
  const { icon, tone, title, caption, pending, paid, share, money } = props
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
