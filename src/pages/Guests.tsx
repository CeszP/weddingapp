import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router-dom'
import {
  Check,
  Copy,
  ExternalLink,
  History,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  StickyNote,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  fetchGroups,
  fetchRsvpHistory,
  groupStatus,
  invitationUrl,
  rsvpChanges,
  rsvpSummary,
  statusBadge,
  statusLabel,
  whatsappLink,
} from '../lib/guests'
import type { GroupStatus, GroupWithGuests, RsvpEntry } from '../lib/guests'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import { LockBanner, useAreaReadOnly } from '../components/Locks'
import { lockErrorMessage } from '../lib/locks'
import CategoryField from '../components/CategoryField'
import type { WeddingContext } from './WeddingLayout'

type Filter = 'all' | 'pending' | 'attending' | 'declined'

type NameRow = { id: string | null; name: string }
type GroupInput = { name: string; passes: string; phone: string; category: string; notes: string; people: NameRow[] }

const emptyInput: GroupInput = { name: '', passes: '1', phone: '', category: '', notes: '', people: [] }

const filterOf: Record<GroupStatus, Filter> = {
  unsent: 'pending',
  waiting: 'pending',
  attending: 'attending',
  declined: 'declined',
}

export default function Guests() {
  const { wedding, live } = useOutletContext<WeddingContext>()
  // Aviso al volver de editar la invitación
  const location = useLocation()
  const [notice, setNotice] = useState<string | null>((location.state as { notice?: string } | null)?.notice ?? null)
  // Invitados cerrados: la pareja solo consulta y manda invitaciones; los cambios se piden
  const readOnly = useAreaReadOnly('guests')
  const [groups, setGroups] = useState<GroupWithGuests[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // Modal de familia: null = cerrado, 'new' = nueva, objeto = editar
  const [editing, setEditing] = useState<GroupWithGuests | 'new' | null>(null)
  const [input, setInput] = useState<GroupInput>(emptyInput)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<GroupWithGuests | null>(null)
  // Historial de respuestas de una familia y link nuevo
  const [history, setHistory] = useState<GroupWithGuests | null>(null)
  const [entries, setEntries] = useState<RsvpEntry[] | null>(null)
  const [regen, setRegen] = useState<GroupWithGuests | null>(null)
  const [onlyChanged, setOnlyChanged] = useState(false)

  const apply = useCallback((res: Awaited<ReturnType<typeof fetchGroups>>) => {
    if (res.error) return setError(res.error)
    setGroups(res.groups)
    setLoaded(true)
  }, [])

  async function reload() {
    apply(await fetchGroups(wedding.id))
  }

  useEffect(() => {
    let cancelled = false
    fetchGroups(wedding.id).then((res) => {
      if (!cancelled) apply(res)
    })
    return () => {
      cancelled = true
    }
  }, [wedding.id, apply, live])

  // En vivo: cuando una familia confirma (o la otra persona edita), se vuelve a leer la lista.
  // También al regresar a la pestaña, por si el celular cortó la conexión en segundo plano.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      // Agrupa varios cambios seguidos (p. ej. un guardado que toca varias filas) en una sola lectura
      timer = setTimeout(() => fetchGroups(wedding.id).then(apply), 300)
    }
    const channel = supabase
      .channel(`guests-${wedding.id}`)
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
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(channel)
    }
  }, [wedding.id, apply])

  const categories = useMemo(
    () => [...new Set(groups.map((g) => g.category).filter((c): c is string => !!c))].sort(),
    [groups],
  )

  const counts = useMemo(() => {
    const c = { all: 0, pending: 0, attending: 0, declined: 0, passes: 0, confirmed: 0 }
    for (const g of groups) {
      c.all++
      c[filterOf[groupStatus(g)]]++
      c.passes += g.passes
      c.confirmed += g.attending_count
    }
    return c
  }, [groups])

  const changedCount = groups.filter((g) => g.rsvp_changed_at).length
  const showChanged = onlyChanged && changedCount > 0
  const q = query.trim().toLowerCase()
  const visible = groups.filter(
    (g) =>
      (!showChanged || !!g.rsvp_changed_at) &&
      (filter === 'all' || filterOf[groupStatus(g)] === filter) &&
      (!q ||
        g.name.toLowerCase().includes(q) ||
        g.guests.some((p) => p.name.toLowerCase().includes(q)) ||
        !!g.notes?.toLowerCase().includes(q)),
  )

  function openNew() {
    setError(null)
    setInput(emptyInput)
    setEditing('new')
  }

  function openEdit(g: GroupWithGuests) {
    setError(null)
    setInput({
      name: g.name,
      passes: String(g.passes),
      phone: g.phone ?? '',
      category: g.category ?? '',
      notes: g.notes ?? '',
      people: g.guests.map((p) => ({ id: p.id, name: p.name })),
    })
    setEditing(g)
  }

  function setPeople(people: NameRow[]) {
    // Los pases nunca quedan por debajo de las personas con nombre
    const passes = Math.max(Number(input.passes) || 1, people.length)
    setInput({ ...input, people, passes: String(passes) })
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    if (!editing) return
    const people = input.people.map((p) => ({ ...p, name: p.name.trim() })).filter((p) => p.name)
    const passes = Number(input.passes)
    if (passes < people.length) {
      return setError(`Hay ${people.length} personas con nombre: los pases no pueden ser menos.`)
    }
    setError(null)
    setSaving(true)

    const row = {
      name: input.name.trim(),
      passes,
      phone: input.phone.trim() || null,
      category: input.category.trim() || null,
      notes: input.notes.trim() || null,
    }

    let groupId: string
    if (editing === 'new') {
      const { data, error } = await supabase
        .from('guest_groups')
        .insert({ ...row, wedding_id: wedding.id })
        .select('id')
        .single()
      if (error) {
        setSaving(false)
        return setError(lockErrorMessage(error.message))
      }
      groupId = data.id
    } else {
      groupId = editing.id
      const { error } = await supabase.from('guest_groups').update(row).eq('id', groupId)
      if (error) {
        setSaving(false)
        return setError(error.message)
      }
    }

    // Personas: borrar las que quitaron, actualizar nombres y agregar nuevas
    const before = editing === 'new' ? [] : editing.guests
    const keptIds = new Set(people.filter((p) => p.id).map((p) => p.id))
    const removed = before.filter((p) => !keptIds.has(p.id)).map((p) => p.id)
    const ops = []
    if (removed.length) ops.push(supabase.from('guests').delete().in('id', removed))
    people.forEach((p, i) => {
      if (p.id) ops.push(supabase.from('guests').update({ name: p.name, position: i }).eq('id', p.id))
      else
        ops.push(
          supabase.from('guests').insert({ wedding_id: wedding.id, group_id: groupId, name: p.name, position: i }),
        )
    })
    const results = await Promise.all(ops)
    const opError = results.find((r) => r.error)?.error

    // Si ya habían confirmado y se quitó a alguien, el conteo de los que van se ajusta
    if (!opError && editing !== 'new' && editing.rsvp_status === 'attending' && removed.length) {
      const stillGoing = editing.guests.filter((p) => p.attending && keptIds.has(p.id)).length
      await supabase
        .from('guest_groups')
        .update({ attending_count: stillGoing, rsvp_status: stillGoing > 0 ? 'attending' : 'declined' })
        .eq('id', groupId)
    }

    setSaving(false)
    if (opError) return setError(opError.message)
    setEditing(null)
    reload()
  }

  async function handleDelete() {
    if (!deleting) return
    setSaving(true)
    const { error } = await supabase.from('guest_groups').delete().eq('id', deleting.id)
    setSaving(false)
    if (error) return setError(error.message)
    setDeleting(null)
    reload()
  }

  async function markSent(g: GroupWithGuests) {
    if (g.sent_at) return
    const sent_at = new Date().toISOString()
    setGroups((all) => all.map((x) => (x.id === g.id ? { ...x, sent_at } : x)))
    await supabase.from('guest_groups').update({ sent_at }).eq('id', g.id)
  }

  async function copyLink(g: GroupWithGuests) {
    await navigator.clipboard.writeText(invitationUrl(g.token))
    setCopiedId(g.id)
    setTimeout(() => setCopiedId((id) => (id === g.id ? null : id)), 2000)
  }

  async function openHistory(g: GroupWithGuests) {
    setHistory(g)
    setEntries(null)
    const res = await fetchRsvpHistory(g.id)
    if (res.error) setError(res.error)
    setEntries(res.entries)
    // Al verlo, el aviso de cambio se da por visto
    if (g.rsvp_changed_at) {
      setGroups((all) => all.map((x) => (x.id === g.id ? { ...x, rsvp_changed_at: null } : x)))
      await supabase.from('guest_groups').update({ rsvp_changed_at: null }).eq('id', g.id)
    }
  }

  // Link nuevo: el anterior deja de funcionar y hay que mandarles el nuevo
  async function regenerateLink() {
    if (!regen) return
    setSaving(true)
    const { error } = await supabase
      .from('guest_groups')
      .update({ token: crypto.randomUUID(), sent_at: null })
      .eq('id', regen.id)
    setSaving(false)
    if (error) return setError(error.message)
    setNotice(`Listo: el link anterior de ${regen.name} ya no funciona. Mándales el nuevo por WhatsApp.`)
    setRegen(null)
    reload()
  }

  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'Todas' },
    { value: 'pending', label: 'Pendientes' },
    { value: 'attending', label: 'Van' },
    { value: 'declined', label: 'No van' },
  ]
  const modalOpen = editing !== null || deleting !== null || regen !== null || history !== null
  const editingName = editing && editing !== 'new' ? editing.name : undefined

  return (
    <div className="guests-page">
      <LockBanner area="guests" />
      {notice && (
        <p className="success-bar" role="status">
          {notice}
          <button type="button" className="link" onClick={() => setNotice(null)}>
            Cerrar
          </button>
        </p>
      )}
      {groups.length > 0 && (
        <div className="page-head">
          <p className="page-summary">
            {counts.all} {counts.all === 1 ? 'familia' : 'familias'} · <strong>{counts.passes}</strong> pases ·{' '}
            <strong>{counts.confirmed}</strong> confirmados
          </p>
          <div className="page-actions">
            <Link to="invitacion" className="button-link secondary-link btn-icon">
              <Mail size={18} /> Editar invitación
            </Link>
            {!readOnly && (
              <button type="button" className="btn-icon" onClick={openNew}>
                <Plus size={18} /> Nueva familia
              </button>
            )}
          </div>
        </div>
      )}

      {error && !modalOpen && <p className="error">{error}</p>}

      {changedCount > 0 && (
        <p className="rsvp-changed-bar" role="status">
          <History size={16} aria-hidden />
          <span>
            {changedCount === 1 ? '1 familia cambió su respuesta' : `${changedCount} familias cambiaron su respuesta`}
          </span>
          <button type="button" className="link" onClick={() => setOnlyChanged(!showChanged)}>
            {showChanged ? 'Ver todas' : changedCount === 1 ? 'Ver cuál' : 'Ver cuáles'}
          </button>
        </p>
      )}

      {groups.length > 0 && (
        <div className="guests-tools">
          <div className="chips chips-4">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`chip ${filter === f.value ? 'active' : ''}`}
                onClick={() => setFilter(f.value)}
              >
                {f.label}
                <span className="chip-amount">
                  {counts[f.value]} {counts[f.value] === 1 ? 'familia' : 'familias'}
                </span>
              </button>
            ))}
          </div>
          <label className="search-field">
            <Search size={16} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar familia, persona o nota"
              aria-label="Buscar familia, persona o nota"
            />
          </label>
        </div>
      )}

      <ul className="guest-list">
        {visible.map((g) => {
          const status = groupStatus(g)
          const unnamed = g.passes - g.guests.length
          return (
            <li key={g.id} className="guest-item">
              <div className="guest-top">
                <div className="guest-heading">
                  <span className="guest-name">{g.name}</span>
                  <span className="guest-meta">
                    {[`${g.passes} ${g.passes === 1 ? 'pase' : 'pases'}`, g.category].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <div className="guest-badges">
                  <span className={`badge ${statusBadge[status]}`}>{statusLabel(g)}</span>
                  {g.rsvp_changed_at && (
                    <button type="button" className="badge badge-changed" onClick={() => openHistory(g)}>
                      Cambió su respuesta
                    </button>
                  )}
                </div>
              </div>

              {(g.guests.length > 0 || unnamed > 0) && (
                <ul className="guest-people">
                  {g.guests.map((p) => (
                    <li key={p.id} className={p.attending === false ? 'not-going' : undefined}>
                      {p.attending === true && <Check size={14} aria-label="Va" />}
                      {p.attending === false && <X size={14} aria-label="No va" />}
                      {p.name}
                    </li>
                  ))}
                  {g.guests.length > 0 && unnamed > 0 && (
                    <li className="guest-unnamed">
                      + {unnamed} {unnamed === 1 ? 'acompañante' : 'acompañantes'}
                    </li>
                  )}
                </ul>
              )}

              {g.rsvp_message && <p className="guest-message">“{g.rsvp_message}”</p>}

              {g.notes && (
                <p className="guest-note">
                  <StickyNote size={14} aria-label="Nota" />
                  {g.notes}
                </p>
              )}

              <div className="guest-actions">
                <a
                  className={`button-link btn-icon btn-sm ${g.sent_at ? 'secondary-link' : ''}`}
                  href={whatsappLink(g)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => markSent(g)}
                >
                  <Send size={16} /> {g.sent_at ? 'Reenviar' : 'Enviar por WhatsApp'}
                </a>
                <div className="guest-icon-actions">
                  {g.rsvp_at && (
                    <button
                      type="button"
                      className="icon-btn"
                      title="Historial de respuestas"
                      aria-label={`Historial de respuestas de ${g.name}`}
                      onClick={() => openHistory(g)}
                    >
                      <History size={18} />
                    </button>
                  )}
                  <button type="button" className="icon-btn" title="Copiar link" onClick={() => copyLink(g)}>
                    {copiedId === g.id ? <Check size={18} /> : <Copy size={18} />}
                  </button>
                  <a
                    className="icon-btn"
                    href={invitationUrl(g.token)}
                    target="_blank"
                    rel="noreferrer"
                    title="Abrir su invitación (también para confirmar por ellos)"
                  >
                    <ExternalLink size={18} />
                  </a>
                  {!readOnly && (
                    <>
                      <button type="button" className="icon-btn" title="Editar" onClick={() => openEdit(g)}>
                        <Pencil size={18} />
                      </button>
                      <button type="button" className="icon-btn" title="Borrar" onClick={() => setDeleting(g)}>
                        <Trash2 size={18} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      {loaded && groups.length === 0 && (
        <section className="card empty-state">
          <div className="icon-bubble icon-couple">
            <Users size={22} />
          </div>
          <h3>Aún no hay invitados</h3>
          <p className="card-caption">
            Agrega a cada familia con sus pases. Después les mandas su invitación por WhatsApp y ellos confirman desde
            ahí, sin registrarse.
          </p>
          <div className="empty-actions">
            {!readOnly && (
              <button type="button" className="btn-icon" onClick={openNew}>
                <Plus size={18} /> Agregar la primera familia
              </button>
            )}
            <Link to="invitacion" className="card-link">
              O empieza por diseñar la invitación →
            </Link>
          </div>
        </section>
      )}
      {groups.length > 0 && visible.length === 0 && <p className="empty-hint">Nadie coincide con este filtro.</p>}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nueva familia' : 'Editar familia'}
        subtitle={editingName}
      >
        <form onSubmit={handleSave} className="modal-form">
          <div className="modal-body">
            <div className="form-grid">
              <label className="span-2">
                Nombre de la familia o invitado
                <input
                  value={input.name}
                  onChange={(e) => setInput({ ...input, name: e.target.value })}
                  placeholder="Familia Pérez"
                  required
                />
              </label>
              <label>
                Pases
                <input
                  type="number"
                  min={Math.max(1, input.people.length)}
                  max={50}
                  value={input.passes}
                  onChange={(e) => setInput({ ...input, passes: e.target.value })}
                  required
                />
              </label>
              <label>
                WhatsApp
                <input
                  type="tel"
                  value={input.phone}
                  onChange={(e) => setInput({ ...input, phone: e.target.value })}
                  placeholder="10 dígitos"
                  autoComplete="off"
                />
              </label>
              <CategoryField
                className="span-2"
                value={input.category}
                onChange={(category) => setInput({ ...input, category })}
                existing={categories}
                placeholder="Familia, amigos, trabajo..."
              />
            </div>

            <fieldset>
              <legend>¿Quiénes son? (opcional)</legend>
              <p className="field-hint">
                Si no los nombras, al confirmar ellos mismos escriben los nombres de quienes van.
              </p>
              {input.people.map((p, i) => (
                <div key={p.id ?? `new-${i}`} className="person-row">
                  <input
                    value={p.name}
                    onChange={(e) =>
                      setPeople(input.people.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
                    }
                    placeholder={`Persona ${i + 1}`}
                    aria-label={`Persona ${i + 1}`}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Quitar persona ${i + 1}`}
                    onClick={() => setPeople(input.people.filter((_, j) => j !== i))}
                  >
                    <X size={18} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="link add-person"
                onClick={() => setPeople([...input.people, { id: null, name: '' }])}
              >
                + Agregar persona
              </button>
            </fieldset>

            <label>
              Notas
              <input
                value={input.notes}
                onChange={(e) => setInput({ ...input, notes: e.target.value })}
                placeholder="Opcional, solo las ven ustedes"
              />
            </label>

            {editing && editing !== 'new' && (
              <fieldset>
                <legend>Link de invitación</legend>
                <p className="field-hint">
                  Si creen que su link llegó a alguien más, generen uno nuevo: el anterior deja de funcionar y su
                  respuesta se conserva.
                </p>
                <button
                  type="button"
                  className="link btn-icon regen-link"
                  onClick={() => {
                    setRegen(editing)
                    setEditing(null)
                  }}
                >
                  <RefreshCw size={16} /> Generar link nuevo
                </button>
              </fieldset>
            )}

            {error && <p className="error">{error}</p>}
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setEditing(null)}>
              Cancelar
            </button>
            <button type="submit" disabled={saving}>
              {saving ? 'Guardando...' : editing === 'new' ? 'Agregar familia' : 'Guardar cambios'}
            </button>
          </footer>
        </form>
      </Modal>

      <ConfirmDialog
        open={regen !== null}
        title="¿Generar un link nuevo?"
        subtitle={regen?.name}
        confirmLabel="Sí, generar"
        busy={saving}
        error={regen ? error : null}
        onConfirm={regenerateLink}
        onClose={() => setRegen(null)}
      >
        <p>
          El link que ya tienen deja de funcionar. Su confirmación se conserva; solo hay que mandarles el link nuevo por
          WhatsApp.
        </p>
      </ConfirmDialog>

      <Modal
        open={history !== null}
        onClose={() => setHistory(null)}
        title="Historial de respuestas"
        subtitle={history?.name}
      >
        <div className="modal-body">
          {entries === null && <p className="field-hint">Cargando...</p>}
          {entries?.length === 0 && <p className="field-hint">Aún no han respondido.</p>}
          {entries && entries.length > 0 && (
            <ol className="rsvp-history">
              {entries.map((e, i) => {
                const prev = entries[i + 1]
                const changes = prev ? rsvpChanges(prev.snapshot, e.snapshot) : []
                const going = e.snapshot.people.filter((p) => p.attending).map((p) => p.name)
                return (
                  <li key={e.id}>
                    <time dateTime={e.created_at}>{formatWhen(e.created_at)}</time>
                    <strong>
                      {rsvpSummary(e.snapshot)}
                      {i === 0 && entries.length > 1 && <span className="badge badge-neutral">Actual</span>}
                    </strong>
                    {going.length > 0 && <span className="rsvp-history-names">{going.join(', ')}</span>}
                    {prev ? (
                      changes.length > 0 && (
                        <ul className="rsvp-history-changes">
                          {changes.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      )
                    ) : (
                      <span className="rsvp-history-first">Primera respuesta</span>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={() => setHistory(null)}>
            Cerrar
          </button>
        </footer>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="¿Borrar esta familia?"
        subtitle={deleting?.name}
        confirmLabel="Sí, borrar"
        danger
        busy={saving}
        error={deleting ? error : null}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      >
        <p className="confirm-warning">
          Se borran también sus personas y su confirmación, y su link deja de funcionar. Esta acción no se puede
          deshacer.
        </p>
      </ConfirmDialog>
    </div>
  )
}

const whenFormat = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const formatWhen = (iso: string) => whenFormat.format(new Date(iso))
