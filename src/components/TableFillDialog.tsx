import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Search } from 'lucide-react'
import Modal from './Modal'
import { plural, seatFamiliesAt } from '../lib/seating'
import type { TablePlan, Unseated } from '../lib/seating'

type Props = {
  plan: TablePlan | null
  unseated: Unseated[]
  onClose: () => void
  onSaved: () => void
}

// Sentar en una mesa a varias familias que aún no tienen lugar
export default function TableFillDialog({ plan, unseated, onClose, onSaved }: Props) {
  return (
    <Modal
      open={plan !== null}
      onClose={onClose}
      title={plan ? `Sentar en ${plan.table.name}` : ''}
      subtitle={plan ? freeLabel(plan.table.seats - plan.used) : undefined}
    >
      {plan && <FillForm key={plan.table.id} plan={plan} unseated={unseated} onSaved={onSaved} />}
    </Modal>
  )
}

function freeLabel(free: number) {
  if (free > 0) return `Le ${free === 1 ? 'queda 1 lugar libre' : `quedan ${free} lugares libres`}`
  return free === 0 ? 'Está llena' : `Tiene ${plural(-free, 'persona', 'personas')} de más`
}

function FillForm({ plan, unseated, onSaved }: Omit<Props, 'onClose'> & { plan: TablePlan }) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const free = plan.table.seats - plan.used
  const picked = unseated.filter((u) => selected.has(u.group.id))
  const adding = picked.reduce((n, u) => n + u.count, 0)
  const q = query.trim().toLowerCase()
  const visible = unseated.filter(
    (u) =>
      !q ||
      u.group.name.toLowerCase().includes(q) ||
      !!u.group.category?.toLowerCase().includes(q) ||
      u.group.guests.some((p) => p.name.toLowerCase().includes(q)),
  )

  function toggle(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const err = await seatFamiliesAt(
      plan.table.id,
      picked.map((u) => u.group),
    )
    setSaving(false)
    if (err) return setError(err)
    onSaved()
  }

  return (
    <form onSubmit={handleSubmit} className="modal-form">
      <div className="modal-body">
        {unseated.length > 6 && (
          <label className="search-field fill-search">
            <Search size={16} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar familia, persona o categoría"
              aria-label="Buscar familia, persona o categoría"
              data-autofocus
            />
          </label>
        )}
        <ul className="fill-list">
          {visible.map((u) => {
            const on = selected.has(u.group.id)
            return (
              <li key={u.group.id}>
                <label className={`fill-item ${on ? 'on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(u.group.id)} />
                  <span className="rsvp-check" aria-hidden>
                    <Check size={16} />
                  </span>
                  <span className="fill-name">
                    {u.group.name}
                    {u.group.category && <span className="fill-meta">{u.group.category}</span>}
                  </span>
                  <span className="fill-count">{plural(u.count, 'lugar', 'lugares')}</span>
                </label>
              </li>
            )
          })}
        </ul>
        {visible.length === 0 && <p className="empty-hint">Nadie coincide con la búsqueda.</p>}
        {error && <p className="error">{error}</p>}
      </div>
      <footer className="modal-foot fill-foot">
        <span className={`fill-total ${adding > free ? 'over-estimate' : ''}`}>
          {adding === 0
            ? 'Elige a quiénes sentar'
            : adding > free
              ? `${plural(adding, 'lugar', 'lugares')}: la mesa se pasa por ${adding - free}`
              : `${plural(adding, 'lugar', 'lugares')} de ${plural(free, 'libre', 'libres')}`}
        </span>
        <button type="submit" disabled={saving || adding === 0}>
          {saving ? 'Guardando...' : picked.length > 1 ? `Sentar ${picked.length} familias` : 'Sentar'}
        </button>
      </footer>
    </form>
  )
}
