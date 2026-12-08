import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import AccountMenu from '../components/AccountMenu'
import type { Database } from '../lib/database.types'

type Wedding = Database['public']['Tables']['weddings']['Row']

export default function Weddings() {
  const [weddings, setWeddings] = useState<Wedding[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [guestEstimate, setGuestEstimate] = useState('')
  const [totalBudget, setTotalBudget] = useState('')
  const [creating, setCreating] = useState(false)

  async function loadWeddings() {
    setLoading(true)
    const { data, error } = await supabase
      .from('weddings')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) setError(error.message)
    else setWeddings(data ?? [])
    setLoading(false)
  }

  useEffect(() => {
    loadWeddings()
  }, [])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setCreating(true)

    const { error } = await supabase.from('weddings').insert({
      name,
      event_date: eventDate || null,
      guest_estimate: guestEstimate ? Number(guestEstimate) : null,
      total_budget: totalBudget ? Number(totalBudget) : null,
    })

    if (error) {
      setError(error.message)
    } else {
      setName('')
      setEventDate('')
      setGuestEstimate('')
      setTotalBudget('')
      await loadWeddings()
    }
    setCreating(false)
  }

  return (
    <div className="weddings-page">
      <div className="top-bar">
        <h1>Tus bodas</h1>
        <AccountMenu />
      </div>

      {loading && <p>Cargando...</p>}
      {error && <p className="error">{error}</p>}

      <ul className="wedding-list">
        {weddings.map((w) => (
          <li key={w.id}>
            <Link to={`/weddings/${w.id}`}>
              {w.name} {w.event_date ? `· ${w.event_date}` : ''}
            </Link>
          </li>
        ))}
        {!loading && weddings.length === 0 && <p>Aún no tienes ninguna boda. Crea la primera.</p>}
      </ul>

      <form onSubmit={handleCreate} className="wedding-create">
        <h2>Crear boda</h2>
        <label>
          Nombre
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          Fecha del evento
          <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
        </label>
        <label>
          Invitados estimados
          <input
            type="number"
            min="0"
            value={guestEstimate}
            onChange={(e) => setGuestEstimate(e.target.value)}
          />
        </label>
        <label>
          Presupuesto de la pareja
          <input
            type="number"
            min="0"
            step="0.01"
            value={totalBudget}
            onChange={(e) => setTotalBudget(e.target.value)}
          />
        </label>
        <button type="submit" disabled={creating}>
          {creating ? 'Creando...' : 'Crear boda'}
        </button>
      </form>
    </div>
  )
}
