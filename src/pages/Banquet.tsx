import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { MessageSquarePlus, Pencil, Plus, Printer, Search, Trash2, TriangleAlert, Utensils } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchGroups } from '../lib/guests'
import type { Guest, GroupWithGuests } from '../lib/guests'
import { lockErrorMessage } from '../lib/locks'
import { createRequest } from '../lib/requests'
import { LockBanner, useAreaReadOnly } from '../components/Locks'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import type { Database } from '../lib/database.types'
import type { WeddingContext } from './WeddingLayout'

type MenuOption = Database['public']['Tables']['menu_options']['Row']
type Table = { id: string; name: string; position: number }
type Person = Guest & { family: string; tableId: string | null }
type Filter = 'all' | 'missing' | 'diet'

async function fetchBanquet(weddingId: string) {
  const [menuRes, groupsRes, tablesRes] = await Promise.all([
    supabase.from('menu_options').select('*').eq('wedding_id', weddingId).order('position').order('created_at'),
    fetchGroups(weddingId),
    supabase.from('seating_tables').select('id, name, position').eq('wedding_id', weddingId).order('position'),
  ])
  const error = menuRes.error?.message ?? groupsRes.error ?? tablesRes.error?.message ?? null
  return { error, menu: menuRes.data ?? [], groups: groupsRes.groups, tables: tablesRes.data ?? [] }
}

// /banquete — menú de la boda, lo que eligió cada invitado, alergias y conteo por mesa para el salón
export default function Banquet() {
  const { wedding, access, reloadRequests, requests } = useOutletContext<WeddingContext>()
  const readOnly = useAreaReadOnly('menu')
  const [menu, setMenu] = useState<MenuOption[]>([])
  const [groups, setGroups] = useState<GroupWithGuests[]>([])
  const [tables, setTables] = useState<Table[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [optionForm, setOptionForm] = useState<MenuOption | 'new' | null>(null)
  const [deleting, setDeleting] = useState<MenuOption | null>(null)
  const [asking, setAsking] = useState<Person | null>(null)
  const approvedCount = requests.filter((r) => r.status === 'approved').length

  const apply = useCallback((res: Awaited<ReturnType<typeof fetchBanquet>>) => {
    if (res.error) return setError(res.error)
    setMenu(res.menu)
    setGroups(res.groups)
    setTables(res.tables)
    setLoaded(true)
  }, [])

  const reload = useCallback(() => fetchBanquet(wedding.id).then(apply), [wedding.id, apply])

  useEffect(() => {
    let cancelled = false
    fetchBanquet(wedding.id).then((res) => {
      if (!cancelled) apply(res)
    })
    return () => {
      cancelled = true
    }
  }, [wedding.id, apply, approvedCount])

  // En vivo: cuando una familia confirma y elige platillo
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(reload, 300)
    }
    const channel = supabase
      .channel(`banquet-${wedding.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'guest_groups', filter: `wedding_id=eq.${wedding.id}` },
        refresh,
      )
      .subscribe()
    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [wedding.id, reload])

  // Solo cuentan quienes confirmaron que van
  const people = useMemo<Person[]>(
    () =>
      groups.flatMap((g) =>
        g.guests
          .filter((p) => p.attending === true)
          .map((p) => ({ ...p, family: g.name, tableId: p.table_id ?? g.table_id })),
      ),
    [groups],
  )
  const pendingPasses = groups.filter((g) => g.rsvp_status === 'pending').reduce((s, g) => s + g.passes, 0)
  const countBy = (list: Person[], optionId: string | null) => list.filter((p) => p.menu_option_id === optionId).length
  const missing = people.filter((p) => !p.menu_option_id)
  const withDiet = people.filter((p) => p.dietary_notes)
  const tableName = (id: string | null) => tables.find((t) => t.id === id)?.name ?? null
  const seatedTables = tables.filter((t) => people.some((p) => p.tableId === t.id))
  const unseated = people.filter((p) => !p.tableId || !tables.some((t) => t.id === p.tableId))

  async function updatePerson(p: Person, patch: Partial<Pick<Guest, 'menu_option_id' | 'dietary_notes'>>) {
    setError(null)
    setGroups((all) =>
      all.map((g) => ({ ...g, guests: g.guests.map((x) => (x.id === p.id ? { ...x, ...patch } : x)) })),
    )
    const { error } = await supabase.from('guests').update(patch).eq('id', p.id)
    if (error) {
      setError(lockErrorMessage(error.message))
      reload()
    }
  }

  async function deleteOption() {
    if (!deleting) return
    const { error } = await supabase.from('menu_options').delete().eq('id', deleting.id)
    if (error) return setError(error.message)
    setDeleting(null)
    reload()
  }

  const q = query.trim().toLowerCase()
  const visible = people.filter(
    (p) =>
      (filter === 'all' || (filter === 'missing' ? !p.menu_option_id : !!p.dietary_notes)) &&
      (!q || p.name.toLowerCase().includes(q) || p.family.toLowerCase().includes(q)),
  )
  const byFamily = visible.reduce<Record<string, Person[]>>((acc, p) => {
    ;(acc[p.family] ??= []).push(p)
    return acc
  }, {})

  if (!loaded) return error ? <p className="error">{error}</p> : <p className="page-loading">Cargando banquete...</p>

  return (
    <div className="banquet-page">
      <LockBanner area="menu" />

      <div className="page-head no-print">
        <p className="page-summary">
          <strong>{people.length}</strong> {people.length === 1 ? 'invitado confirmado' : 'invitados confirmados'}
          {menu.length > 0 && (
            <>
              {' '}
              · <strong>{people.length - missing.length}</strong> con platillo
            </>
          )}
          {pendingPasses > 0 && ` · ${pendingPasses} pases sin responder`}
        </p>
        <div className="page-actions">
          {menu.length > 0 && people.length > 0 && (
            <button type="button" className="secondary btn-icon" onClick={() => window.print()}>
              <Printer size={18} /> Imprimir para el salón
            </button>
          )}
          {access.canManage && (
            <button type="button" className="btn-icon" onClick={() => setOptionForm('new')}>
              <Plus size={18} /> Platillo
            </button>
          )}
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <h2 className="print-title">
        {wedding.name} · Banquete ({people.length} invitados)
      </h2>

      {menu.length === 0 ? (
        <section className="card empty-state">
          <div className="icon-bubble icon-gold">
            <Utensils size={22} />
          </div>
          <h3>{access.canManage ? 'Arma el menú' : 'Aún no hay menú'}</h3>
          <p className="card-caption">
            {access.canManage
              ? 'Agrega los platillos (p. ej. filete, salmón, vegetariano, infantil). Al confirmar, cada invitado elige el suyo y anota sus alergias.'
              : `${access.plannerName ?? 'Su planner'} aún no define los platillos. Cuando lo haga, cada invitado elegirá el suyo al confirmar.`}
          </p>
          {access.canManage && (
            <button type="button" className="btn-icon" onClick={() => setOptionForm('new')}>
              <Plus size={18} /> Agregar el primer platillo
            </button>
          )}
        </section>
      ) : (
        <>
          <section className="card">
            <header className="card-head">
              <div className="icon-bubble icon-gold">
                <Utensils size={20} />
              </div>
              <div>
                <h3>Platillos</h3>
                <p className="card-caption">Lo que eligieron los invitados confirmados</p>
              </div>
            </header>
            <ul className="menu-counts">
              {menu.map((m) => {
                const n = countBy(people, m.id)
                return (
                  <li key={m.id}>
                    <div className="menu-count-head">
                      <div>
                        <strong>{m.name}</strong>
                        {m.description && <span className="menu-desc">{m.description}</span>}
                      </div>
                      <span className="menu-count">{n}</span>
                      {access.canManage && (
                        <span className="menu-option-actions no-print">
                          <button
                            type="button"
                            className="icon-btn"
                            title="Editar platillo"
                            onClick={() => setOptionForm(m)}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Borrar platillo"
                            onClick={() => setDeleting(m)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </span>
                      )}
                    </div>
                    <div className="progress">
                      <div
                        className="progress-fill"
                        style={{ width: `${people.length ? (n / people.length) * 100 : 0}%` }}
                      />
                    </div>
                  </li>
                )
              })}
              {missing.length > 0 && (
                <li className="menu-missing">
                  <div className="menu-count-head">
                    <div>
                      <strong>Sin elegir</strong>
                      <span className="menu-desc">Confirmaron pero no eligieron platillo</span>
                    </div>
                    <span className="menu-count">{missing.length}</span>
                  </div>
                </li>
              )}
            </ul>
          </section>

          {withDiet.length > 0 && (
            <section className="card">
              <header className="card-head">
                <div className="icon-bubble icon-warning">
                  <TriangleAlert size={20} />
                </div>
                <div>
                  <h3>Alergias y restricciones</h3>
                  <p className="card-caption">
                    {withDiet.length} {withDiet.length === 1 ? 'persona' : 'personas'}
                  </p>
                </div>
              </header>
              <ul className="diet-list">
                {withDiet.map((p) => (
                  <li key={p.id}>
                    <strong>{p.name}</strong>
                    <span>
                      {[p.family, tableName(p.tableId), menu.find((m) => m.id === p.menu_option_id)?.name]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <em>{p.dietary_notes}</em>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {seatedTables.length > 0 && (
            <section className="card">
              <header className="card-head">
                <div>
                  <h3>Por mesa</h3>
                  <p className="card-caption">Para que los meseros sepan qué llevar a cada mesa</p>
                </div>
              </header>
              <div className="table-scroll">
                <table className="per-table">
                  <thead>
                    <tr>
                      <th>Mesa</th>
                      {menu.map((m) => (
                        <th key={m.id}>{m.name}</th>
                      ))}
                      {missing.length > 0 && <th>Sin elegir</th>}
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ...seatedTables.map((t) => ({
                        key: t.id,
                        name: t.name,
                        list: people.filter((p) => p.tableId === t.id),
                      })),
                      ...(unseated.length ? [{ key: 'none', name: 'Sin mesa', list: unseated }] : []),
                    ].map((row) => (
                      <tr key={row.key}>
                        <th scope="row">{row.name}</th>
                        {menu.map((m) => (
                          <td key={m.id}>{countBy(row.list, m.id) || '·'}</td>
                        ))}
                        {missing.length > 0 && <td>{countBy(row.list, null) || '·'}</td>}
                        <td>
                          <strong>{row.list.length}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {people.length > 0 && (
            <section className="banquet-people no-print">
              <div className="guests-tools">
                <div className="chips chips-3">
                  {(
                    [
                      ['all', 'Todos', people.length],
                      ['missing', 'Sin elegir', missing.length],
                      ['diet', 'Con alergias', withDiet.length],
                    ] as const
                  ).map(([value, label, n]) => (
                    <button
                      key={value}
                      type="button"
                      className={`chip ${filter === value ? 'active' : ''}`}
                      onClick={() => setFilter(value)}
                    >
                      {label}
                      <span className="chip-amount">{n}</span>
                    </button>
                  ))}
                </div>
                <label className="search-field">
                  <Search size={16} aria-hidden />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar invitado o familia"
                    aria-label="Buscar invitado o familia"
                  />
                </label>
              </div>

              <ul className="banquet-families">
                {Object.entries(byFamily).map(([family, list]) => (
                  <li key={family} className="card">
                    <h4>{family}</h4>
                    {list.map((p) => (
                      <div key={p.id} className="banquet-person">
                        <span className="banquet-name">{p.name}</span>
                        {readOnly ? (
                          <>
                            <span className="banquet-choice">
                              {menu.find((m) => m.id === p.menu_option_id)?.name ?? <em>Sin elegir</em>}
                              {p.dietary_notes && <small>{p.dietary_notes}</small>}
                            </span>
                            {wedding.planner_id && (
                              <button
                                type="button"
                                className="icon-btn"
                                title="Solicitar cambio de platillo"
                                aria-label={`Solicitar cambio de platillo de ${p.name}`}
                                onClick={() => setAsking(p)}
                              >
                                <MessageSquarePlus size={16} />
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <select
                              value={p.menu_option_id ?? ''}
                              onChange={(e) => updatePerson(p, { menu_option_id: e.target.value || null })}
                              aria-label={`Platillo de ${p.name}`}
                            >
                              <option value="">Sin elegir</option>
                              {menu.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                            <input
                              defaultValue={p.dietary_notes ?? ''}
                              placeholder="Alergias"
                              aria-label={`Alergias de ${p.name}`}
                              maxLength={300}
                              onBlur={(e) => {
                                const v = e.target.value.trim() || null
                                if (v !== (p.dietary_notes ?? null)) updatePerson(p, { dietary_notes: v })
                              }}
                            />
                          </>
                        )}
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
              {visible.length === 0 && <p className="empty-hint">Nadie coincide con este filtro.</p>}
            </section>
          )}

          {people.length === 0 && (
            <p className="empty-hint">
              Aún nadie confirma. Cuando las familias respondan su invitación, aquí verás lo que eligió cada quien.
            </p>
          )}
        </>
      )}

      <Modal
        open={optionForm !== null}
        onClose={() => setOptionForm(null)}
        title={optionForm === 'new' ? 'Nuevo platillo' : 'Editar platillo'}
      >
        {optionForm && (
          <OptionForm
            weddingId={wedding.id}
            option={optionForm === 'new' ? null : optionForm}
            nextPosition={menu.length}
            onCancel={() => setOptionForm(null)}
            onSaved={() => {
              setOptionForm(null)
              reload()
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="¿Borrar este platillo?"
        subtitle={deleting?.name}
        confirmLabel="Sí, borrar"
        danger
        onConfirm={deleteOption}
        onClose={() => setDeleting(null)}
      >
        <p className="confirm-warning">
          {deleting && countBy(people, deleting.id) > 0
            ? `${countBy(people, deleting.id)} invitados lo eligieron y quedarán "sin elegir".`
            : 'Nadie lo ha elegido todavía.'}
        </p>
      </ConfirmDialog>

      <Modal open={asking !== null} onClose={() => setAsking(null)} title="Cambiar platillo" subtitle={asking?.name}>
        {asking && (
          <MenuChoiceForm
            person={asking}
            menu={menu}
            weddingId={wedding.id}
            plannerName={access.plannerName}
            onCancel={() => setAsking(null)}
            onSent={() => {
              setAsking(null)
              reloadRequests()
            }}
          />
        )}
      </Modal>
    </div>
  )
}

function OptionForm(props: {
  weddingId: string
  option: MenuOption | null
  nextPosition: number
  onCancel: () => void
  onSaved: () => void
}) {
  const { weddingId, option, nextPosition, onCancel, onSaved } = props
  const [name, setName] = useState(option?.name ?? '')
  const [description, setDescription] = useState(option?.description ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const row = { name: name.trim(), description: description.trim() || null }
    const { error } = option
      ? await supabase.from('menu_options').update(row).eq('id', option.id)
      : await supabase.from('menu_options').insert({ ...row, wedding_id: weddingId, position: nextPosition })
    setBusy(false)
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <form onSubmit={save} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        <label>
          Nombre
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Filete en salsa de vino"
            required
            data-autofocus
          />
        </label>
        <label>
          Descripción
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Opcional: guarnición, si es infantil, vegetariano..."
          />
        </label>
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={busy}>
          {busy ? 'Guardando...' : option ? 'Guardar' : 'Agregar platillo'}
        </button>
      </footer>
    </form>
  )
}

// Banquete cerrado: la pareja pide el cambio de platillo de una persona; al aprobarse se aplica solo
function MenuChoiceForm(props: {
  person: Person
  menu: MenuOption[]
  weddingId: string
  plannerName: string | null
  onCancel: () => void
  onSent: () => void
}) {
  const { person, menu, weddingId, plannerName, onCancel, onSent } = props
  const [optionId, setOptionId] = useState(person.menu_option_id ?? '')
  const [diet, setDiet] = useState(person.dietary_notes ?? '')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameOf = (id: string | null) => menu.find((m) => m.id === id)?.name ?? null
  const changed = optionId !== (person.menu_option_id ?? '') || diet.trim() !== (person.dietary_notes ?? '')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const err = await createRequest({
      weddingId,
      kind: 'menu_choice',
      changes: {
        guest_id: person.id,
        guest_name: person.name,
        menu_option_id: optionId || null,
        menu_name: nameOf(optionId || null),
        dietary_notes: diet.trim() || null,
      },
      before: { menu_name: nameOf(person.menu_option_id), dietary_notes: person.dietary_notes },
      message,
    })
    setBusy(false)
    if (err) return setError(err)
    onSent()
  }

  return (
    <form onSubmit={submit} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        <p className="form-note">
          El banquete ya cerró. Si {plannerName ?? 'su planner'} lo aprueba, el cambio se aplica solo.
        </p>
        <label>
          Platillo
          <select value={optionId} onChange={(e) => setOptionId(e.target.value)}>
            <option value="">Sin elegir</option>
            {menu.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Alergias o restricciones
          <input value={diet} onChange={(e) => setDiet(e.target.value)} maxLength={300} placeholder="Opcional" />
        </label>
        <label>
          Mensaje
          <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Opcional" />
        </label>
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={busy || !changed}>
          {busy ? 'Enviando...' : 'Enviar solicitud'}
        </button>
      </footer>
    </form>
  )
}
