import { useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import { joinDayGuest, nameKey } from '../lib/day'

// Elegir o cambiar el nombre del invitado en la página del QR. Si otro celular ya usa ese nombre,
// lo dice y no deja continuar hasta que escriba uno distinto (con apellido o apodo).
export default function GuestNameDialog({
  open,
  token,
  guestKey,
  current,
  taken,
  onSaved,
  onClose,
}: {
  open: boolean
  token: string
  guestKey: string
  /** El nombre que tiene ahora (para no "guardar" el mismo) */
  current: string | null
  /** Un nombre que ya se sabe ocupado: abre el aviso de una vez */
  taken: string | null
  onSaved: (name: string) => void
  onClose: () => void
}) {
  const [name, setName] = useState(taken ? `${taken} ` : (current ?? ''))
  const [takenNames, setTakenNames] = useState<Record<string, string>>(taken ? { [nameKey(taken)]: taken } : {})
  const [lastTaken, setLastTaken] = useState<string | null>(taken)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Al abrirse otra vez, empieza con lo que corresponde
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  const openKey = open ? `${taken ?? ''}|${current ?? ''}` : null
  if (openKey !== openedFor) {
    setOpenedFor(openKey)
    if (open) {
      setName(taken ? `${taken} ` : (current ?? ''))
      setLastTaken(taken)
      if (taken) setTakenNames((t) => ({ ...t, [nameKey(taken)]: taken }))
      setError(null)
    }
  }

  const key = nameKey(name)
  const isTaken = key in takenNames
  const unchanged = current !== null && key === nameKey(current) && name.trim() === current
  const canSave = key.length > 0 && !isTaken && !unchanged && !busy

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    const clean = name.trim().replace(/\s+/g, ' ')
    setBusy(true)
    setError(null)
    const res = await joinDayGuest(token, guestKey, clean)
    setBusy(false)
    if (res === 'taken') {
      setTakenNames((t) => ({ ...t, [nameKey(clean)]: clean }))
      setLastTaken(clean)
      return
    }
    if (res === 'error') return setError('No pudimos guardar tu nombre. Revisa tu conexión e intenta de nuevo.')
    onSaved(clean)
  }

  return (
    <Modal open={open} onClose={onClose} title={lastTaken ? 'Ese nombre ya está en uso' : '¿Cómo te llamas?'}>
      <form onSubmit={submit} className="modal-form">
        <div className="modal-body">
          {lastTaken && (
            <p className="guest-name-taken">
              Ya hay alguien llamado <strong>{lastTaken}</strong> en esta boda. Agrega tu apellido o un apodo para que
              no los confundan en las fotos ni en el juego.
            </p>
          )}
          <label>
            Tu nombre
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoComplete="name"
              aria-invalid={isTaken || undefined}
              data-autofocus
            />
          </label>
          {isTaken && <p className="field-hint warning-text">Escribe un nombre distinto para continuar.</p>}
          {error && <p className="error">{error}</p>}
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" disabled={!canSave}>
            {busy ? 'Guardando...' : 'Continuar'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
