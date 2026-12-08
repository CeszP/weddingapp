import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarHeart, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { daysUntil, formatLongDate } from '../lib/dates'
import AccountMenu from '../components/AccountMenu'
import Modal from '../components/Modal'
import type { Database } from '../lib/database.types'

type Wedding = Database['public']['Tables']['weddings']['Row']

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
  const [weddings, setWeddings] = useState<Wedding[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [guestEstimate, setGuestEstimate] = useState('')
  const [totalBudget, setTotalBudget] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    supabase
      .from('weddings')
      .select('*')
      .order('event_date', { ascending: true, nullsFirst: false })
      .then(({ data, error }) => {
        if (error) setError(error.message)
        else setWeddings(data ?? [])
        setLoading(false)
      })
  }, [])

  function openCreate() {
    setError(null)
    setShowCreate(true)
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setCreating(true)

    const { data, error } = await supabase
      .from('weddings')
      .insert({
        name,
        event_date: eventDate || null,
        guest_estimate: guestEstimate ? Number(guestEstimate) : null,
        total_budget: totalBudget ? Number(totalBudget) : null,
      })
      .select('id')
      .single()

    setCreating(false)
    if (error) setError(error.message)
    // Recién creada: directo a su tablero
    else navigate(`/weddings/${data.id}`)
  }

  return (
    <div className="weddings-page">
      <header className="app-header">
        <div className="top-bar">
          <span className="brand">Lazo</span>
          <AccountMenu />
        </div>
        <h1>Tus bodas</h1>
      </header>

      <main className="app-main">
        {loading && <p className="page-loading">Cargando...</p>}
        {error && !showCreate && <p className="error">{error}</p>}

        {!loading && weddings.length === 0 && (
          <section className="card empty-state">
            <div className="icon-bubble icon-gold">
              <CalendarHeart size={22} />
            </div>
            <h3>Empieza con tu boda</h3>
            <p className="card-caption">Con la fecha, los invitados y el presupuesto armamos tu tablero.</p>
            <button type="button" className="btn-icon" onClick={openCreate}>
              <Plus size={18} /> Crear mi boda
            </button>
          </section>
        )}

        {weddings.length > 0 && (
          <ul className="wedding-grid">
            {weddings.map((w) => (
              <li key={w.id}>
                <Link to={`/weddings/${w.id}`} className="wedding-card">
                  <span className="wedding-card-name">{w.name}</span>
                  <span className="wedding-card-date">
                    {w.event_date ? formatLongDate(w.event_date) : 'Fecha por definir'}
                    {w.guest_estimate ? ` · ${w.guest_estimate} invitados` : ''}
                  </span>
                  <span className="wedding-card-days">{countdownLabel(w.event_date)}</span>
                </Link>
              </li>
            ))}
            <li>
              <button type="button" className="wedding-card" onClick={openCreate}>
                <Plus size={18} /> Nueva boda
              </button>
            </li>
          </ul>
        )}
      </main>

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Nueva boda">
        <form onSubmit={handleCreate} className="modal-form">
          <div className="modal-body">
            {error && <p className="error">{error}</p>}
            <div className="form-grid">
              <label className="span-2">
                Nombre
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ana & Luis"
                  required
                />
              </label>
              <label>
                Fecha de la boda
                <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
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
            </div>
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setShowCreate(false)}>
              Cancelar
            </button>
            <button type="submit" disabled={creating}>
              {creating ? 'Creando...' : 'Crear boda'}
            </button>
          </footer>
        </form>
      </Modal>
    </div>
  )
}
