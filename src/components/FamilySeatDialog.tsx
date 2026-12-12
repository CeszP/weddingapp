import { useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import { plural, saveFamilySeats, seatsOf, tableOption } from '../lib/seating'
import type { TablePlan } from '../lib/seating'
import type { GroupWithGuests } from '../lib/guests'

type Props = {
  group: GroupWithGuests | null
  tables: TablePlan[]
  onClose: () => void
  onSaved: () => void
}

// ¿En qué mesa va esta familia? Toda junta o, si hace falta, separada persona por persona.
export default function FamilySeatDialog({ group, tables, onClose, onSaved }: Props) {
  return (
    <Modal open={group !== null} onClose={onClose} title="¿En qué mesa van?" subtitle={group?.name}>
      {group && <SeatForm key={group.id} group={group} tables={tables} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  )
}

type Row = { key: string; label: string; size: number }

function SeatForm({ group, tables, onClose, onSaved }: Props & { group: GroupWithGuests }) {
  const seats = seatsOf(group)
  const going = seats.filter((s) => s.going)
  const unnamed = going.filter((s) => !s.guest)

  // Una fila por persona con nombre; los acompañantes sin nombre se mueven juntos
  const rows: Row[] = [
    ...going.flatMap((s) => (s.guest ? [{ key: s.guest.id, label: s.guest.name, size: 1 }] : [])),
    ...(unnamed.length
      ? [{ key: 'unnamed', label: plural(unnamed.length, 'acompañante sin nombre', 'acompañantes sin nombre'), size: unnamed.length }]
      : []),
  ]
  const current = (key: string) =>
    (key === 'unnamed' ? group.table_id : going.find((s) => s.guest?.id === key)?.tableId) ?? ''

  const initial = Object.fromEntries(rows.map((r) => [r.key, current(r.key)]))
  const together = new Set(Object.values(initial)).size <= 1
  const [split, setSplit] = useState(!together)
  const [main, setMain] = useState(together ? (Object.values(initial)[0] ?? '') : '')
  const [byRow, setByRow] = useState<Record<string, string>>(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const assigned = (key: string) => (split ? byRow[key] : main)

  // Mesas que quedarían pasadas de lugares con esta elección
  const overflows = tables.flatMap((plan) => {
    const adding = rows.filter((r) => assigned(r.key) === plan.table.id).reduce((n, r) => n + r.size, 0)
    if (!adding) return []
    const { free } = tableOption(plan, group.id)
    return adding > free ? [`${plan.table.name} quedaría con ${plan.table.seats - free + adding} de ${plan.table.seats} lugares.`] : []
  })

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const byGuest: Record<string, string | null> = {}
    for (const r of rows) if (r.key !== 'unnamed') byGuest[r.key] = assigned(r.key) || null
    // Quien ya no va deja su lugar
    for (const s of seats) if (!s.going && s.guest && s.tableId) byGuest[s.guest.id] = null
    // Los acompañantes sin nombre (y quien se agregue después) van con la primera fila
    const groupTable = (assigned('unnamed') ?? assigned(rows[0]?.key ?? '')) || null
    const err = await saveFamilySeats(group.id, byGuest, rows.length ? groupTable : null)
    setSaving(false)
    if (err) return setError(err)
    onSaved()
  }

  const options = (
    <>
      <option value="">Sin mesa</option>
      {tables.map((plan) => (
        <option key={plan.table.id} value={plan.table.id}>
          {tableOption(plan, group.id).label}
        </option>
      ))}
    </>
  )

  return (
    <form onSubmit={handleSubmit} className="modal-form">
      <div className="modal-body">
        {rows.length === 0 ? (
          <p className="field-hint">Avisaron que no asistirán, así que no ocupan lugar.</p>
        ) : !split ? (
          <label>
            {going.length === 1 ? 'Mesa' : `Mesa para las ${going.length} personas`}
            <select value={main} onChange={(e) => setMain(e.target.value)} data-autofocus>
              {options}
            </select>
          </label>
        ) : (
          <div className="seat-rows">
            {rows.map((r) => (
              <label key={r.key} className="seat-row">
                <span>{r.label}</span>
                <select value={byRow[r.key]} onChange={(e) => setByRow({ ...byRow, [r.key]: e.target.value })}>
                  {options}
                </select>
              </label>
            ))}
          </div>
        )}

        {overflows.map((o) => (
          <p key={o} className="field-hint over-estimate">
            {o}
          </p>
        ))}

        {rows.length > 1 &&
          (split ? (
            <button
              type="button"
              className="link seat-toggle"
              onClick={() => {
                setMain(byRow[rows[0].key])
                setSplit(false)
              }}
            >
              Sentarlos a todos juntos
            </button>
          ) : (
            <button
              type="button"
              className="link seat-toggle"
              onClick={() => {
                setByRow(Object.fromEntries(rows.map((r) => [r.key, main])))
                setSplit(true)
              }}
            >
              Separar a la familia en varias mesas
            </button>
          ))}

        {error && <p className="error">{error}</p>}
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onClose}>
          Cancelar
        </button>
        {rows.length === 0 ? (
          // Ya no van: solo queda liberar el lugar que tenían
          seats.some((s) => s.tableId) && (
            <button type="submit" disabled={saving}>
              {saving ? 'Guardando...' : 'Liberar su lugar'}
            </button>
          )
        ) : (
          <button type="submit" disabled={saving}>
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
        )}
      </footer>
    </form>
  )
}
