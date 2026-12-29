import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Check, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { daysUntil, formatDate } from '../lib/dates'
import type { Database } from '../lib/database.types'
import Modal from './Modal'
import type { WeddingContext } from '../pages/WeddingLayout'

type Task = Database['public']['Tables']['honeymoon_tasks']['Row']

// Pendientes primero (los que tienen fecha, por fecha); los listos al final
function sortTasks(tasks: Task[]) {
  return [...tasks].sort((a, b) => {
    if (!!a.done_at !== !!b.done_at) return a.done_at ? 1 : -1
    if (a.done_at && b.done_at) return b.done_at.localeCompare(a.done_at)
    if (a.due_date !== b.due_date) return !a.due_date ? 1 : !b.due_date ? -1 : a.due_date.localeCompare(b.due_date)
    return a.position - b.position || a.created_at.localeCompare(b.created_at)
  })
}

export default function HoneymoonTasks({ weddingId }: { weddingId: string }) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDue, setEditDue] = useState('')
  const [saving, setSaving] = useState(false)
  // El último que se borró desde la lista, para poder deshacerlo
  const [removed, setRemoved] = useState<Task | null>(null)
  const { live } = useOutletContext<WeddingContext>()

  const fetchTasks = useCallback(
    () => supabase.from('honeymoon_tasks').select('*').eq('wedding_id', weddingId),
    [weddingId],
  )

  useEffect(() => {
    let cancelled = false
    fetchTasks().then(({ data, error }) => {
      if (cancelled) return
      if (error) setError(error.message)
      else setTasks(data ?? [])
      setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [fetchTasks, live])

  async function reload() {
    const { data, error } = await fetchTasks()
    if (error) setError(error.message)
    else setTasks(data ?? [])
  }

  async function toggle(t: Task) {
    const done_at = t.done_at ? null : new Date().toISOString()
    setTasks((all) => all.map((x) => (x.id === t.id ? { ...x, done_at } : x)))
    const { error } = await supabase.from('honeymoon_tasks').update({ done_at }).eq('id', t.id)
    if (error) {
      setError(error.message)
      reload()
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    const title = newTitle.trim()
    if (!title) return
    setError(null)
    setAdding(true)
    const position = Math.max(0, ...tasks.map((t) => t.position)) + 1
    const { error } = await supabase.from('honeymoon_tasks').insert({ wedding_id: weddingId, title, position })
    setAdding(false)
    if (error) return setError(error.message)
    setNewTitle('')
    reload()
  }

  function openEdit(t: Task) {
    setError(null)
    setEditTitle(t.title)
    setEditDue(t.due_date ?? '')
    setEditing(t)
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault()
    if (!editing) return
    setSaving(true)
    const { error } = await supabase
      .from('honeymoon_tasks')
      .update({ title: editTitle.trim(), due_date: editDue || null })
      .eq('id', editing.id)
    setSaving(false)
    if (error) return setError(error.message)
    setEditing(null)
    reload()
  }

  async function remove() {
    if (!editing) return
    setSaving(true)
    const { error } = await supabase.from('honeymoon_tasks').delete().eq('id', editing.id)
    setSaving(false)
    if (error) return setError(error.message)
    setEditing(null)
    reload()
  }

  // Borrar desde la lista, sin abrir el pendiente; se puede deshacer
  async function removeTask(t: Task) {
    setError(null)
    setTasks((all) => all.filter((x) => x.id !== t.id))
    const { error } = await supabase.from('honeymoon_tasks').delete().eq('id', t.id)
    if (error) {
      setError(error.message)
      return reload()
    }
    setRemoved(t)
  }

  async function undoRemove() {
    if (!removed) return
    const t = removed
    setRemoved(null)
    const { error } = await supabase.from('honeymoon_tasks').insert(t)
    if (error) setError(error.message)
    reload()
  }

  const done = tasks.filter((t) => t.done_at).length

  return (
    <section className="card tasks-card">
      <div className="tasks-head">
        <h3>Pendientes</h3>
        {tasks.length > 0 && (
          <span className="card-caption">
            {done} de {tasks.length} {tasks.length === 1 ? 'listo' : 'listos'}
          </span>
        )}
      </div>

      {loaded && tasks.length === 0 && (
        <p className="empty-hint">Nada pendiente. Agrega lo que no se les debe olvidar.</p>
      )}

      <ul className="task-list">
        {sortTasks(tasks).map((t) => {
          const days = t.due_date ? daysUntil(t.due_date) : null
          return (
            <li key={t.id} className={`task ${t.done_at ? 'done' : ''}`}>
              <label className="task-check">
                <input
                  type="checkbox"
                  checked={!!t.done_at}
                  onChange={() => toggle(t)}
                  aria-label={t.done_at ? `Marcar "${t.title}" como pendiente` : `Marcar "${t.title}" como listo`}
                />
                <span className="rsvp-check" aria-hidden>
                  <Check size={14} />
                </span>
              </label>
              <button type="button" className="task-body" onClick={() => openEdit(t)} title="Editar">
                <span className="task-title">{t.title}</span>
                {t.due_date && (
                  <span className={`task-due ${!t.done_at && days !== null && days < 0 ? 'overdue' : ''}`}>
                    {formatDate(t.due_date)}
                  </span>
                )}
              </button>
              <button
                type="button"
                className="icon-btn task-remove"
                onClick={() => removeTask(t)}
                aria-label={`Borrar el pendiente "${t.title}"`}
                title="Borrar pendiente"
              >
                <Trash2 size={16} />
              </button>
            </li>
          )
        })}
      </ul>

      <form className="task-add" onSubmit={add}>
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Agregar pendiente"
          aria-label="Nuevo pendiente"
          maxLength={160}
        />
        <button type="submit" className="btn-icon" disabled={adding || !newTitle.trim()} aria-label="Agregar">
          <Plus size={18} />
        </button>
      </form>
      {removed && (
        <p className="undo-bar" role="status">
          Borraste “{removed.title}”.
          <button type="button" className="link" onClick={undoRemove}>
            Deshacer
          </button>
        </p>
      )}
      {error && !editing && <p className="error">{error}</p>}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Editar pendiente">
        <form onSubmit={saveEdit} className="modal-form">
          <div className="modal-body">
            <label>
              Pendiente
              <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required maxLength={160} />
            </label>
            <label>
              Para cuándo (opcional)
              <input type="date" value={editDue} onChange={(e) => setEditDue(e.target.value)} />
            </label>
            {error && <p className="error">{error}</p>}
          </div>
          <footer className="modal-foot">
            <button type="button" className="link danger-link" onClick={remove} disabled={saving}>
              Borrar pendiente
            </button>
            <button type="button" className="secondary" onClick={() => setEditing(null)}>
              Cancelar
            </button>
            <button type="submit" disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </footer>
        </form>
      </Modal>
    </section>
  )
}
