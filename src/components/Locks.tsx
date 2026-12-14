import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { CalendarClock, Lock as LockIcon, LockOpen, MessageSquarePlus, Settings2 } from 'lucide-react'
import Modal from './Modal'
import { supabase } from '../lib/supabase'
import { formatDate } from '../lib/dates'
import { areaInfo, areaLabels, areas, lockState, suggestedDate } from '../lib/locks'
import type { Area } from '../lib/locks'
import { createRequest } from '../lib/requests'
import type { WeddingContext } from '../pages/WeddingLayout'

/** ¿La persona ve esta sección en solo lectura? (cerró y no es quien organiza) */
export function useAreaReadOnly(area: Area) {
  const { wedding, access, locks } = useOutletContext<WeddingContext>()
  return lockState(locks, area, !!wedding.planner_id).locked && !access.canManage
}

function daysText(n: number) {
  return n === 1 ? 'mañana' : `en ${n} días`
}

// Aviso arriba de Invitados, Banquete o Mesas: cuándo cierra, o que ya cerró y cómo pedir cambios
export function LockBanner({ area }: { area: Area }) {
  const { wedding, access, locks, reloadRequests } = useOutletContext<WeddingContext>()
  const [asking, setAsking] = useState(false)
  const state = lockState(locks, area, !!wedding.planner_id)
  if (!state.date) return null
  const planner = access.role === 'planner'

  if (!state.locked) {
    return (
      <p className="lock-banner upcoming">
        <CalendarClock size={16} aria-hidden />
        <span>
          {areaLabels[area]} cierra el <strong>{formatDate(state.date)}</strong> ({daysText(state.daysLeft ?? 0)}).{' '}
          {planner ? 'Después, la pareja te pedirá los cambios.' : 'Después, los cambios se piden a su planner.'}
        </span>
      </p>
    )
  }

  return (
    <div className={`lock-banner ${access.canManage ? 'manager' : 'locked'}`}>
      {access.canManage ? <LockOpen size={16} aria-hidden /> : <LockIcon size={16} aria-hidden />}
      <span>
        {access.canManage
          ? `Cerrado para la pareja desde el ${formatDate(state.date)}. Tú sí puedes editar.`
          : `${areaLabels[area]} cerró el ${formatDate(state.date)}. Para cambiar algo, pídeselo a ${access.plannerName ?? 'su planner'}.`}
      </span>
      {!access.canManage && (
        <button type="button" className="secondary btn-icon btn-sm" onClick={() => setAsking(true)}>
          <MessageSquarePlus size={16} /> Solicitar cambio
        </button>
      )}
      <AreaNoteDialog
        open={asking}
        area={area}
        weddingId={wedding.id}
        plannerName={access.plannerName}
        onClose={() => setAsking(false)}
        onSent={reloadRequests}
      />
    </div>
  )
}

// Cambio descrito con texto en algo cerrado (p. ej. "agregar a mi primo Juan a la familia Pérez")
export function AreaNoteDialog(props: {
  open: boolean
  area: Area
  weddingId: string
  plannerName: string | null
  onClose: () => void
  onSent: () => void
}) {
  const { open, area, weddingId, plannerName, onClose, onSent } = props
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const err = await createRequest({ weddingId, kind: 'area_note', changes: { area }, message })
    setBusy(false)
    if (err) return setError(err)
    setMessage('')
    onSent()
    onClose()
  }

  const placeholders: Record<Area, string> = {
    guests: 'P. ej. agregar a mi primo Juan a la familia Pérez (1 pase más)',
    menu: 'P. ej. la familia López cambia a 3 menús infantiles',
    tables: 'P. ej. pasar a la familia Ruiz a la mesa 4',
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Cambio en ${areaLabels[area].toLowerCase()}`}
      subtitle={`Se lo pedimos a ${plannerName ?? 'su planner'}`}
    >
      <form onSubmit={submit} className="modal-form">
        <div className="modal-body">
          {error && <p className="error">{error}</p>}
          <label>
            ¿Qué necesitan cambiar?
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={placeholders[area]}
              required
              data-autofocus
            />
          </label>
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" disabled={busy || !message.trim()}>
            {busy ? 'Enviando...' : 'Enviar solicitud'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}

// Tarjeta del tablero (bodas con planner): fechas de cierre con su cuenta regresiva
export function LocksCard() {
  const { wedding, access, locks, reloadWedding } = useOutletContext<WeddingContext>()
  const [editing, setEditing] = useState(false)
  if (!wedding.planner_id) return null
  const canEdit = access.role === 'planner' && access.canManage
  const states = areas.map((a) => ({ area: a, ...lockState(locks, a, true) }))
  const anyDate = states.some((s) => s.date)
  if (!anyDate && !canEdit) return null

  return (
    <section className="card">
      <header className="card-head">
        <div className="icon-bubble icon-neutral">
          <LockIcon size={20} />
        </div>
        <div>
          <h3>Cierres</h3>
          <p className="card-caption">
            {canEdit
              ? 'Desde cada fecha, la pareja te pide los cambios'
              : 'Desde cada fecha, los cambios se piden a su planner'}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setEditing(true)}
            aria-label="Configurar cierres"
            title="Configurar cierres"
          >
            <Settings2 size={18} />
          </button>
        )}
      </header>
      {anyDate ? (
        <ul className="locks-list">
          {states.map((s) => (
            <li key={s.area}>
              <Link
                to={`/weddings/${wedding.id}/${s.area === 'guests' ? 'invitados' : s.area === 'menu' ? 'banquete' : 'mesas'}`}
              >
                {areaLabels[s.area]}
              </Link>
              <span>{s.date ? formatDate(s.date) : 'Sin fecha'}</span>
              {s.date && (
                <span
                  className={`badge ${s.locked ? 'badge-neutral' : (s.daysLeft ?? 0) <= 7 ? 'badge-pending' : 'badge-paid'}`}
                >
                  {s.locked ? 'Cerrado' : daysText(s.daysLeft ?? 0)}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="card-foot">
          <span>Pon fechas para cerrar invitados, banquete y mesas antes de la boda.</span>
          <button type="button" className="link card-link" onClick={() => setEditing(true)}>
            Configurar cierres →
          </button>
        </div>
      )}
      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="Cierres"
        subtitle="Desde esa fecha la pareja ya no edita directo"
      >
        {editing && (
          <LocksForm
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false)
              reloadWedding()
            }}
          />
        )}
      </Modal>
    </section>
  )
}

function LocksForm({ onCancel, onSaved }: { onCancel: () => void; onSaved: () => void }) {
  const { wedding, locks } = useOutletContext<WeddingContext>()
  const [dates, setDates] = useState<Record<Area, string>>(() => {
    const out = { guests: '', menu: '', tables: '' }
    for (const l of locks) out[l.area as Area] = l.lock_date
    return out
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const set = areas.filter((a) => dates[a]).map((a) => ({ wedding_id: wedding.id, area: a, lock_date: dates[a] }))
    const cleared = areas.filter((a) => !dates[a])
    const [up, del] = await Promise.all([
      set.length ? supabase.from('wedding_locks').upsert(set) : Promise.resolve({ error: null }),
      cleared.length
        ? supabase.from('wedding_locks').delete().eq('wedding_id', wedding.id).in('area', cleared)
        : Promise.resolve({ error: null }),
    ])
    setBusy(false)
    const err = up.error ?? del.error
    if (err) return setError(err.message)
    onSaved()
  }

  return (
    <form onSubmit={save} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        {areas.map((a) => {
          const suggestion = suggestedDate(wedding.event_date, areaInfo[a].suggestedDays)
          return (
            <div key={a} className="lock-row">
              <label>
                {areaLabels[a]}
                <input type="date" value={dates[a]} onChange={(e) => setDates({ ...dates, [a]: e.target.value })} />
              </label>
              <p className="field-hint">
                Congela {areaInfo[a].what}.{' '}
                {suggestion && dates[a] !== suggestion && (
                  <button type="button" className="link" onClick={() => setDates({ ...dates, [a]: suggestion })}>
                    Usar {areaInfo[a].suggestedDays} días antes ({formatDate(suggestion)})
                  </button>
                )}
                {dates[a] && (
                  <button type="button" className="link" onClick={() => setDates({ ...dates, [a]: '' })}>
                    Quitar
                  </button>
                )}
              </p>
            </div>
          )
        })}
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={busy}>
          {busy ? 'Guardando...' : 'Guardar'}
        </button>
      </footer>
    </form>
  )
}
