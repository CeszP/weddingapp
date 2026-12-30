import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarX,
  CircleCheck,
  Inbox,
  Lock as LockIcon,
  Package,
  Plus,
  TriangleAlert,
  UserPlus,
  Users,
} from 'lucide-react'
import { daysUntil, formatDate, formatLongDate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { areaLabels } from '../lib/locks'
import { loadPortfolio } from '../lib/portfolio'
import type { Collection, PortfolioInput, PortfolioWedding } from '../lib/portfolio'
import { daysLabel, itemLink, SOON_DAYS, urgency } from '../lib/upcoming'

// Cierres y confirmaciones que conviene ver con tiempo
const LOCK_WARN_DAYS = 14
const RSVP_WARN_DAYS = 45
const MAX_COLLECTIONS = 6

function countdown(eventDate: string | null) {
  if (!eventDate) return 'Sin fecha'
  const d = daysUntil(eventDate)
  if (d > 1) return `Faltan ${d} días`
  if (d === 1) return 'Es mañana'
  if (d === 0) return 'Es hoy'
  return 'Ya se celebró'
}

const areaPath = { guests: 'invitados', menu: 'banquete', tables: 'mesas' } as const

type Todo = { key: string; icon: ReactNode; to: string; wedding: string; text: string }

function todosFor(w: PortfolioWedding): Todo[] {
  const base = `/weddings/${w.id}`
  const out: Todo[] = []
  if (w.requests > 0)
    out.push({
      key: `${w.id}-req`,
      icon: <Inbox size={16} />,
      to: `${base}/solicitudes`,
      wedding: w.name,
      text: `${w.requests} ${w.requests === 1 ? 'solicitud' : 'solicitudes'} por revisar`,
    })
  if (!w.coupleJoined)
    out.push({
      key: `${w.id}-couple`,
      icon: <UserPlus size={16} />,
      to: `${base}?invitar=1`,
      wedding: w.name,
      text: 'La pareja aún no se une',
    })
  if (!w.event_date)
    out.push({
      key: `${w.id}-date`,
      icon: <CalendarX size={16} />,
      to: base,
      wedding: w.name,
      text: 'Sin fecha de boda',
    })
  if (w.nextLock && w.nextLock.daysLeft <= LOCK_WARN_DAYS)
    out.push({
      key: `${w.id}-lock`,
      icon: <LockIcon size={16} />,
      to: `${base}/${areaPath[w.nextLock.area]}`,
      wedding: w.name,
      text: `${areaLabels[w.nextLock.area]} cierra ${w.nextLock.daysLeft === 0 ? 'hoy' : w.nextLock.daysLeft === 1 ? 'mañana' : `en ${w.nextLock.daysLeft} días`}`,
    })
  const days = w.event_date ? daysUntil(w.event_date) : null
  if (w.waiting > 0 && days !== null && days >= 0 && days <= RSVP_WARN_DAYS)
    out.push({
      key: `${w.id}-rsvp`,
      icon: <Users size={16} />,
      to: `${base}/invitados`,
      wedding: w.name,
      text: `${w.waiting} ${w.waiting === 1 ? 'invitado' : 'invitados'} sin confirmar`,
    })
  return out
}

// Mis bodas: lo que organiza el planner, con lo que tiene por cobrar y lo que requiere su atención
export default function PlannerPortfolio({ weddings, onNew }: { weddings: PortfolioInput[]; onNew: () => void }) {
  const [data, setData] = useState<{ weddings: PortfolioWedding[]; collections: Collection[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = () =>
      loadPortfolio(weddings).then((res) => {
        if (cancelled) return
        if (res.error) setError(res.error)
        else setData(res)
      })
    load()
    // Al volver a la pestaña: la pareja pudo pagar, confirmar o pedir algo
    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [weddings])

  if (error) return <p className="error">{error}</p>
  if (!data) return <p className="page-loading">Cargando tus bodas...</p>

  // Los totales se suman en una sola moneda (la más común); el resto se ve en su tarjeta
  const currencyCount = new Map<string, number>()
  for (const w of data.weddings) currencyCount.set(w.currency, (currencyCount.get(w.currency) ?? 0) + 1)
  const currency = [...currencyCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'MXN'
  const mixed = currencyCount.size > 1
  const money = (n: number, c = currency) => formatMoney(n, c)

  const active = data.weddings.filter((w) => !w.event_date || daysUntil(w.event_date) >= 0)
  const past = data.weddings.filter((w) => w.event_date && daysUntil(w.event_date) < 0)
  const inCurrency = data.weddings.filter((w) => w.currency === currency)
  const sum = (f: (w: PortfolioWedding) => number) => inCurrency.reduce((s, w) => s + f(w), 0)
  const contracted = sum((w) => w.contracted)
  const collected = sum((w) => w.collected)
  const pending = sum((w) => w.pending)
  const overdue = sum((w) => w.overdue)
  const withCost = inCurrency.filter((w) => w.cost !== null)
  const margin = withCost.reduce((s, w) => s + w.contracted - (w.cost ?? 0), 0)
  const marginBase = withCost.reduce((s, w) => s + w.contracted, 0)
  const requests = data.weddings.reduce((s, w) => s + w.requests, 0)
  const nextWedding = active.find((w) => w.event_date)

  // Cobros: lo vencido y lo de los próximos 30 días; si no hay, el siguiente que venga
  const soon = data.collections.filter((c) => c.days <= SOON_DAYS)
  const shown = (soon.length > 0 ? soon : data.collections.slice(0, 1)).slice(0, MAX_COLLECTIONS)
  const hidden = soon.length - shown.length

  const todos = active.flatMap(todosFor)

  return (
    <div className="portfolio">
      <div className="page-head">
        <p className="page-summary">
          {active.length} {active.length === 1 ? 'boda en curso' : 'bodas en curso'}
          {nextWedding?.event_date && (
            <>
              {' · '}la siguiente: <strong>{nextWedding.name}</strong>,{' '}
              {countdown(nextWedding.event_date).toLowerCase()}
            </>
          )}
        </p>
        <div className="page-actions">
          <Link to="/paquetes" className="button-link secondary-link btn-icon">
            <Package size={18} /> Paquetes
          </Link>
          <button type="button" className="btn-icon" onClick={onNew}>
            <Plus size={18} /> Nueva boda
          </button>
        </div>
      </div>

      <h2 className="section-title">Resumen</h2>
      <div className="portfolio-stats">
        <div className="portfolio-stat">
          <span>Por cobrar</span>
          <strong>{money(pending)}</strong>
          <small className={overdue > 0 ? 'text-danger' : undefined}>
            {overdue > 0 ? `${money(overdue)} vencido` : 'Nada vencido'}
          </small>
        </div>
        <div className="portfolio-stat">
          <span>Cobrado</span>
          <strong>{money(collected)}</strong>
          <small>de {money(contracted)} contratado</small>
        </div>
        {withCost.length > 0 && (
          <div className="portfolio-stat">
            <span>Tu margen</span>
            <strong className={margin < 0 ? 'text-danger' : undefined}>{money(margin)}</strong>
            <small>
              {marginBase > 0 ? `${Math.round((margin / marginBase) * 100)}% de lo contratado` : 'Sin servicios'}
              {withCost.length < inCurrency.length && ' con costo'}
            </small>
          </div>
        )}
        {requests > 0 ? (
          <Link to={firstRequestLink(data.weddings)} className="portfolio-stat attention">
            <span>Solicitudes</span>
            <strong>{requests}</strong>
            <small>por revisar</small>
          </Link>
        ) : (
          <div className="portfolio-stat">
            <span>Solicitudes</span>
            <strong>0</strong>
            <small>Todo respondido</small>
          </div>
        )}
      </div>
      {mixed && <p className="field-hint">Los totales solo suman las bodas en {currency}.</p>}

      <h2 className="section-title">Cobros y pendientes</h2>
      <div className="portfolio-row">
        <section className="card">
          <header className="card-head">
            <div>
              <h3>Próximos cobros</h3>
              <p className="card-caption">
                {soon.length > 0 ? `Vencidos y de los próximos ${SOON_DAYS} días` : 'Nada en los próximos 30 días'}
              </p>
            </div>
          </header>
          {shown.length === 0 ? (
            <p className="portfolio-empty">
              <CircleCheck size={16} /> No hay cobros pendientes con fecha.
            </p>
          ) : (
            <ul className="collection-list">
              {shown.map((c) => (
                <li key={`${c.weddingId}-${c.key}`} className={urgency(c.days)}>
                  <Link to={itemLink(c.weddingId, c)}>
                    <span className="collection-main">
                      <strong>{c.weddingName}</strong>
                      <span>
                        {c.concept}
                        {c.payerType === 'third_party' && c.payerName ? ` · paga ${c.payerName}` : ''}
                      </span>
                    </span>
                    <span className="collection-amount">
                      <strong>{money(c.amount, c.currency)}</strong>
                      <span className="collection-days" title={formatDate(c.due)}>
                        {daysLabel(c.days)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {hidden > 0 && <p className="card-caption portfolio-more">y {hidden} más en las próximas semanas</p>}
        </section>

        <section className="card">
          <header className="card-head">
            <div>
              <h3>Pendientes</h3>
              <p className="card-caption">Lo que necesita tu atención</p>
            </div>
          </header>
          {todos.length === 0 ? (
            <p className="portfolio-empty">
              <CircleCheck size={16} /> Todo al día.
            </p>
          ) : (
            <ul className="todo-list">
              {todos.map((t) => (
                <li key={t.key}>
                  <Link to={t.to}>
                    <span className="todo-icon">{t.icon}</span>
                    <span>
                      <strong>{t.wedding}</strong> · {t.text}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {active.length > 0 && (
        <h2 className="section-title">
          {active.length === 1 ? 'Tu boda en curso' : `Tus ${active.length} bodas en curso`}
        </h2>
      )}
      {active.length > 0 && (
        <ul className="portfolio-grid">
          {active.map((w) => (
            <PortfolioCard key={w.id} w={w} />
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <details className="portfolio-past">
          <summary>
            Ya se celebraron ({past.length}){past.some((w) => w.pending > 0) && ' · con saldo por cobrar'}
          </summary>
          <ul className="portfolio-grid">
            {[...past].reverse().map((w) => (
              <PortfolioCard key={w.id} w={w} />
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function firstRequestLink(weddings: PortfolioWedding[]) {
  const w = weddings.find((x) => x.requests > 0)
  return w ? `/weddings/${w.id}/solicitudes` : '/'
}

// Dos bodas el mismo día: solo se avisa (puede haber otro equipo o salón); con horas si ya las tienen
function sameDayText(w: PortfolioWedding) {
  const others = w.sameDay.map((o) => (o.time ? `${o.name} (${o.time})` : o.name)).join(', ')
  const sameTime = !!w.time && w.sameDay.some((o) => o.time === w.time)
  return `${sameTime ? 'Misma hora' : 'Mismo día'} que ${others}${w.time ? ` · esta es a las ${w.time}` : ''}`
}

function PortfolioCard({ w }: { w: PortfolioWedding }) {
  const money = (n: number) => formatMoney(n, w.currency)
  const pct = w.contracted > 0 ? Math.min(Math.round((w.collected / w.contracted) * 100), 100) : 0
  return (
    <li>
      <Link to={`/weddings/${w.id}`} className="wedding-card portfolio-card">
        <span className="wedding-card-name">{w.name}</span>
        <span className="wedding-card-date">
          {w.event_date ? formatLongDate(w.event_date) : 'Fecha por definir'} · {countdown(w.event_date)}
        </span>
        <span className="portfolio-badges">
          {w.coupleJoined ? (
            <span className="badge badge-paid">Pareja unida</span>
          ) : (
            <span className="badge badge-pending">Falta la pareja</span>
          )}
          {w.requests > 0 && (
            <span className="badge badge-pending">
              {w.requests} {w.requests === 1 ? 'solicitud' : 'solicitudes'}
            </span>
          )}
          {w.overdue > 0 && <span className="badge badge-overdue">{money(w.overdue)} vencido</span>}
        </span>
        {w.sameDay.length > 0 && (
          <span className="same-day-note">
            <TriangleAlert size={14} aria-hidden />
            <span>{sameDayText(w)}</span>
          </span>
        )}
        {w.services > 0 ? (
          <span className="portfolio-money">
            <span className="progress" role="img" aria-label={`Cobrado ${pct}%`}>
              <span className="progress-fill fill-couple" style={{ width: `${pct}%` }} />
            </span>
            <span className="portfolio-money-text">
              <span>
                Cobrado <strong>{money(w.collected)}</strong> de {money(w.contracted)}
              </span>
              {w.pending > 0 ? <span>Faltan {money(w.pending)}</span> : <span className="text-ok">Liquidada</span>}
            </span>
          </span>
        ) : (
          <span className="portfolio-money-text muted">Sin servicios registrados</span>
        )}
        <span className="portfolio-foot">
          <span>
            {w.passes > 0
              ? `${w.confirmed} de ${w.passes} confirmados`
              : w.guest_estimate
                ? `${w.guest_estimate} invitados estimados`
                : 'Sin invitados aún'}
          </span>
          {w.nextLock ? (
            <span>
              {areaLabels[w.nextLock.area]} cierra el {formatDate(w.nextLock.date)}
            </span>
          ) : w.locked.length > 0 ? (
            <span>Cerrado: {w.locked.map((a) => areaLabels[a].toLowerCase()).join(', ')}</span>
          ) : null}
        </span>
      </Link>
    </li>
  )
}
