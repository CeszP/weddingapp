import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Armchair, Check, CircleAlert, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchGroups, statusLabel } from '../lib/guests'
import type { GroupWithGuests } from '../lib/guests'
import { buildPlan, nextTableNumber, plural, releaseStale } from '../lib/seating'
import type { FamilyAtTable, SeatingTable, TablePlan } from '../lib/seating'
import type { WeddingContext } from './WeddingLayout'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import FamilySeatDialog from '../components/FamilySeatDialog'
import { LockBanner, useAreaReadOnly } from '../components/Locks'
import { lockErrorMessage } from '../lib/locks'
import TableFillDialog from '../components/TableFillDialog'

async function fetchSeating(weddingId: string) {
  const [tables, groups] = await Promise.all([
    supabase.from('seating_tables').select('*').eq('wedding_id', weddingId).order('position').order('created_at'),
    fetchGroups(weddingId),
  ])
  return {
    tables: tables.data ?? [],
    groups: groups.groups,
    error: tables.error?.message ?? groups.error,
  }
}

type TableInput = { count: string; seats: string; name: string }

const listFormat = new Intl.ListFormat('es', { type: 'conjunction' })

// "Juan, María y 2 acompañantes". Si nadie tiene nombre, basta con el nombre de la familia.
function peopleText(f: FamilyAtTable) {
  const names = f.going.flatMap((s) => (s.guest ? [s.guest.name] : []))
  if (!names.length) return null
  const unnamed = f.going.length - names.length
  return listFormat.format(unnamed ? [...names, plural(unnamed, 'acompañante', 'acompañantes')] : names)
}

const UNSEATED_PREVIEW = 8

export default function Tables() {
  const { wedding, live } = useOutletContext<WeddingContext>()
  // Mesas cerradas: la pareja consulta e imprime; los cambios se piden
  const readOnly = useAreaReadOnly('tables')
  const [tables, setTables] = useState<SeatingTable[]>([])
  const [groups, setGroups] = useState<GroupWithGuests[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)

  // Diálogos
  const [tableForm, setTableForm] = useState<SeatingTable | 'new' | null>(null)
  const [input, setInput] = useState<TableInput>({ count: '1', seats: '10', name: '' })
  const [deleting, setDeleting] = useState<TablePlan | null>(null)
  const [seating, setSeating] = useState<GroupWithGuests | null>(null)
  const [fillingId, setFillingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const apply = useCallback((res: Awaited<ReturnType<typeof fetchSeating>>) => {
    if (res.error) return setError(res.error)
    setTables(res.tables)
    setGroups(res.groups)
    setLoaded(true)
  }, [])

  async function reload() {
    apply(await fetchSeating(wedding.id))
  }

  useEffect(() => {
    let cancelled = false
    const load = () =>
      fetchSeating(wedding.id).then((res) => {
        if (!cancelled) apply(res)
      })
    load()
    // Al regresar a la pestaña: alguien pudo haber confirmado mientras tanto
    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [wedding.id, apply, live])

  const plan = useMemo(() => buildPlan(tables, groups), [tables, groups])
  const filling = plan.tables.find((p) => p.table.id === fillingId) ?? null
  const unseatedSeats = plan.needed - plan.seated

  const q = query.trim().toLowerCase()
  const unseatedVisible = plan.unseated.filter(
    (u) =>
      !q ||
      u.group.name.toLowerCase().includes(q) ||
      !!u.group.category?.toLowerCase().includes(q) ||
      u.group.guests.some((p) => p.name.toLowerCase().includes(q)),
  )
  const unseatedShown = q || showAll ? unseatedVisible : unseatedVisible.slice(0, UNSEATED_PREVIEW)

  function openNew() {
    setError(null)
    const lastSeats = tables.at(-1)?.seats ?? 10
    // La primera vez se propone cuántas mesas harían falta para quienes ya están en la lista
    const suggested = tables.length === 0 && plan.needed > 0 ? Math.ceil(plan.needed / lastSeats) : 1
    setInput({ count: String(suggested), seats: String(lastSeats), name: '' })
    setTableForm('new')
  }

  function openEdit(t: SeatingTable) {
    setError(null)
    setInput({ count: '1', seats: String(t.seats), name: t.name })
    setTableForm(t)
  }

  async function handleSaveTable(e: FormEvent) {
    e.preventDefault()
    if (!tableForm) return
    setError(null)
    setSaving(true)
    const seats = Number(input.seats)
    let res
    if (tableForm === 'new') {
      const count = Number(input.count)
      const start = nextTableNumber(tables)
      const position = Math.max(-1, ...tables.map((t) => t.position)) + 1
      res = await supabase.from('seating_tables').insert(
        Array.from({ length: count }, (_, i) => ({
          wedding_id: wedding.id,
          name: count === 1 && input.name.trim() ? input.name.trim() : `Mesa ${start + i}`,
          seats,
          position: position + i,
        })),
      )
    } else {
      res = await supabase.from('seating_tables').update({ name: input.name.trim(), seats }).eq('id', tableForm.id)
    }
    setSaving(false)
    if (res.error) return setError(lockErrorMessage(res.error.message))
    setTableForm(null)
    reload()
  }

  async function handleDelete() {
    if (!deleting) return
    setSaving(true)
    const { error } = await supabase.from('seating_tables').delete().eq('id', deleting.table.id)
    setSaving(false)
    if (error) return setError(error.message)
    setDeleting(null)
    reload()
  }

  async function handleRelease() {
    setSaving(true)
    const err = await releaseStale(plan.stale)
    setSaving(false)
    if (err) return setError(err)
    reload()
  }

  const newCount = Number(input.count) || 0
  const newSeats = Number(input.seats) || 0
  const start = nextTableNumber(tables)
  const modalOpen = tableForm !== null || deleting !== null || seating !== null || filling !== null

  return (
    <div className="tables-page">
      <h2 className="print-title">{wedding.name} · Mesas</h2>
      <LockBanner area="tables" />

      {tables.length > 0 && (
        <div className="page-head">
          <p className="page-summary">
            {plural(tables.length, 'mesa', 'mesas')} · {plural(plan.capacity, 'lugar', 'lugares')} ·{' '}
            <strong>{plan.seated}</strong> de {plan.needed} personas sentadas
          </p>
          <div className="page-actions">
            <button type="button" className="secondary btn-icon" onClick={() => window.print()}>
              <Printer size={18} /> Imprimir
            </button>
            {!readOnly && (
              <button type="button" className="btn-icon" onClick={openNew}>
                <Plus size={18} /> Nuevas mesas
              </button>
            )}
          </div>
        </div>
      )}

      {error && !modalOpen && <p className="error">{error}</p>}

      {plan.stale.count > 0 && !readOnly && (
        <div className="seating-notice">
          <CircleAlert size={18} aria-hidden />
          <p>
            {plan.stale.count === 1
              ? 'Una persona avisó que ya no va, pero sigue en una mesa.'
              : `${plan.stale.count} personas avisaron que ya no van, pero siguen en una mesa.`}
          </p>
          <button type="button" className="secondary btn-sm" onClick={handleRelease} disabled={saving}>
            Liberar sus lugares
          </button>
        </div>
      )}

      {tables.length > 0 && (
        <div className="seating">
          <aside className="card unseated">
            <div className="unseated-head">
              <h3>Sin mesa</h3>
              {unseatedSeats > 0 && (
                <span className="card-caption">{plural(unseatedSeats, 'persona', 'personas')}</span>
              )}
            </div>
            {plan.capacity < plan.needed && (
              <p className="field-hint over-estimate">
                Las mesas suman {plan.capacity} lugares para {plan.needed} personas: faltan{' '}
                {plan.needed - plan.capacity}.
              </p>
            )}

            {groups.length === 0 ? (
              <p className="card-caption">
                Aún no hay invitados.{' '}
                <Link to={`/weddings/${wedding.id}/invitados`} className="card-link">
                  Agrégalos en Invitados →
                </Link>
              </p>
            ) : plan.unseated.length === 0 ? (
              <p className="unseated-done">
                <Check size={18} /> Todos tienen lugar.
              </p>
            ) : (
              <>
                {plan.unseated.length > UNSEATED_PREVIEW && (
                  <label className="search-field">
                    <Search size={16} aria-hidden />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Buscar"
                      aria-label="Buscar familia, persona o categoría"
                    />
                  </label>
                )}
                <ul className="unseated-list">
                  {unseatedShown.map((u) => (
                    <li key={u.group.id}>
                      <button
                        type="button"
                        className="unseated-item"
                        onClick={() => setSeating(u.group)}
                        disabled={readOnly}
                      >
                        <span className="unseated-name">
                          {u.group.name}
                          <span className="unseated-meta">
                            {[
                              u.group.category,
                              statusLabel(u.group),
                              u.seatedElsewhere ? `${u.seatedElsewhere} ya en mesa` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        <span className="unseated-count" title={plural(u.count, 'lugar', 'lugares')}>
                          {u.count}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {q && unseatedVisible.length === 0 && <p className="empty-hint">Nadie coincide.</p>}
                {!q && unseatedVisible.length > UNSEATED_PREVIEW && (
                  <button type="button" className="link unseated-more" onClick={() => setShowAll(!showAll)}>
                    {showAll ? 'Ver menos' : `Ver las ${unseatedVisible.length} familias`}
                  </button>
                )}
              </>
            )}
          </aside>

          <div className="table-grid">
            {plan.tables.map((p) => {
              const over = p.used > p.table.seats
              const full = p.used === p.table.seats
              return (
                <section key={p.table.id} className="card table-card">
                  <div className="table-head">
                    <h3>{p.table.name}</h3>
                    <span className={`table-count ${over ? 'over' : ''}`}>
                      {p.used} de {p.table.seats}
                    </span>
                    {!readOnly && (
                      <div className="table-icons">
                        <button
                          type="button"
                          className="icon-btn"
                          title="Editar mesa"
                          onClick={() => openEdit(p.table)}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Borrar mesa"
                          onClick={() => {
                            setError(null)
                            setDeleting(p)
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="progress">
                    <div
                      className={`progress-fill ${over ? 'fill-danger' : full ? '' : 'fill-couple'}`}
                      style={{ width: `${Math.min(100, (p.used / p.table.seats) * 100)}%` }}
                    />
                  </div>
                  {over && (
                    <p className="field-hint over-estimate">
                      Se pasa por {plural(p.used - p.table.seats, 'persona', 'personas')}.
                    </p>
                  )}

                  {p.families.length === 0 ? (
                    <p className="card-caption">Mesa vacía.</p>
                  ) : (
                    <ul className="table-families">
                      {p.families.map((f) => {
                        const people = peopleText(f)
                        const gone = f.notGoing.flatMap((s) => (s.guest ? [s.guest.name] : []))
                        return (
                          <li key={f.group.id}>
                            <button
                              type="button"
                              className={`table-family ${f.going.length === 0 ? 'stale' : ''}`}
                              onClick={() => setSeating(f.group)}
                              title={readOnly ? undefined : 'Cambiar de mesa'}
                              disabled={readOnly}
                            >
                              <span className="table-family-head">
                                <span className="table-family-name">{f.group.name}</span>
                                <span className="table-family-count">{f.going.length || '—'}</span>
                              </span>
                              {people && <span className="table-family-people">{people}</span>}
                              {f.going.length === 0 ? (
                                <span className="table-family-gone">Avisaron que no asistirán</span>
                              ) : (
                                gone.length > 0 && (
                                  <span className="table-family-gone">Ya no va: {listFormat.format(gone)}</span>
                                )
                              )}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}

                  {plan.unseated.length > 0 && !readOnly && (
                    <button type="button" className="link add-row table-add" onClick={() => setFillingId(p.table.id)}>
                      + Sentar familias aquí
                    </button>
                  )}
                </section>
              )
            })}
          </div>
        </div>
      )}

      {loaded && tables.length === 0 && (
        <section className="card empty-state">
          <div className="icon-bubble icon-couple">
            <Armchair size={22} />
          </div>
          <h3>Aún no hay mesas</h3>
          <p className="card-caption">
            Crea las mesas con sus lugares y sienta a cada familia. Mientras no respondan, cada familia ocupa todos sus
            pases; cuando confirmen, solo quienes van.
          </p>
          {plan.needed > 0 && (
            <p className="card-caption">
              Hoy tienen <strong>{plan.needed}</strong> personas por acomodar.
            </p>
          )}
          {!readOnly && (
            <button type="button" className="btn-icon" onClick={openNew}>
              <Plus size={18} /> Crear mesas
            </button>
          )}
        </section>
      )}

      <Modal
        open={tableForm !== null}
        onClose={() => setTableForm(null)}
        title={tableForm === 'new' ? 'Nuevas mesas' : 'Editar mesa'}
        subtitle={tableForm && tableForm !== 'new' ? tableForm.name : undefined}
      >
        <form onSubmit={handleSaveTable} className="modal-form">
          <div className="modal-body">
            <div className="form-grid">
              {tableForm === 'new' && (
                <label>
                  ¿Cuántas mesas?
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={input.count}
                    onChange={(e) => setInput({ ...input, count: e.target.value })}
                    required
                  />
                </label>
              )}
              <label className={tableForm === 'new' ? undefined : 'span-2'}>
                {tableForm === 'new' ? 'Lugares por mesa' : 'Lugares'}
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={input.seats}
                  onChange={(e) => setInput({ ...input, seats: e.target.value })}
                  required
                />
              </label>
              {(tableForm !== 'new' || newCount === 1) && (
                <label className="span-2">
                  Nombre
                  <input
                    value={input.name}
                    onChange={(e) => setInput({ ...input, name: e.target.value })}
                    placeholder={tableForm === 'new' ? `Mesa ${start}` : undefined}
                    required={tableForm !== 'new'}
                    maxLength={60}
                  />
                </label>
              )}
            </div>
            {tableForm === 'new' && newCount > 1 && (
              <p className="field-hint">
                Se llamarán Mesa {start} a Mesa {start + newCount - 1}. Después puedes cambiarle el nombre a cada una.
              </p>
            )}
            {tableForm === 'new' && newCount > 0 && newSeats > 0 && plan.needed > 0 && (
              <p className="field-hint">
                Con estas mesas tendrían {plan.capacity + newCount * newSeats} lugares para {plan.needed} personas.
              </p>
            )}
            {error && <p className="error">{error}</p>}
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setTableForm(null)}>
              Cancelar
            </button>
            <button type="submit" disabled={saving}>
              {saving
                ? 'Guardando...'
                : tableForm === 'new'
                  ? newCount > 1
                    ? `Crear ${newCount} mesas`
                    : 'Crear mesa'
                  : 'Guardar cambios'}
            </button>
          </footer>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="¿Borrar esta mesa?"
        subtitle={deleting?.table.name}
        confirmLabel="Sí, borrar"
        danger
        busy={saving}
        error={deleting ? error : null}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      >
        <p className="confirm-warning">
          {deleting && deleting.used > 0
            ? `${plural(deleting.used, 'persona sentada aquí regresa', 'personas sentadas aquí regresan')} a "Sin mesa".`
            : 'La mesa está vacía.'}
        </p>
      </ConfirmDialog>

      <FamilySeatDialog
        group={seating}
        tables={plan.tables}
        onClose={() => setSeating(null)}
        onSaved={() => {
          setSeating(null)
          reload()
        }}
      />

      <TableFillDialog
        plan={filling}
        unseated={plan.unseated}
        onClose={() => setFillingId(null)}
        onSaved={() => {
          setFillingId(null)
          reload()
        }}
      />
    </div>
  )
}
