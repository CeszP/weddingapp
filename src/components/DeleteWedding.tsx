import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from './Modal'
import { supabase } from '../lib/supabase'
import type { Access, Wedding } from '../lib/roles'

const messages: Record<string, string> = {
  not_authenticated: 'Tu sesión expiró. Vuelve a entrar.',
  not_allowed: 'No tienes permiso para borrar esta boda.',
}

// Al final del tablero: borrar la boda con todo (datos, fotos y documentos). Lo hace el servidor porque
// los archivos no se borran solos con la boda. Puede la pareja, o el planner si la boda aún no tiene pareja.
export default function DeleteWedding({ wedding, access }: { wedding: Wedding; access: Access }) {
  const navigate = useNavigate()
  const [allowed, setAllowed] = useState(access.role === 'couple')
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // El planner solo la borra mientras la pareja no se haya unido. Se vuelve a revisar cada vez que
  // la boda se recarga o regresan a la pestaña (la pareja pudo unirse mientras tanto); si la
  // consulta falla, no se muestra.
  useEffect(() => {
    if (access.role !== 'planner') return
    let cancelled = false
    const check = () =>
      supabase.rpc('wedding_people', { w: wedding.id }).then(({ data, error }) => {
        if (!cancelled) setAllowed(!error && !(data ?? []).some((p: { role: string }) => p.role === 'couple'))
      })
    check()
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [access.role, wedding])

  if (!allowed) return null
  const matches = typed.trim().toLowerCase() === wedding.name.trim().toLowerCase()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!matches) return
    setError(null)
    setBusy(true)
    const { error } = await supabase.functions.invoke('delete-wedding', { body: { weddingId: wedding.id } })
    if (error) {
      const context = (error as { context?: unknown }).context
      const code =
        context instanceof Response
          ? await context
              .json()
              .then((b: { error?: string }) => b.error)
              .catch(() => undefined)
          : undefined
      setBusy(false)
      return setError((code && messages[code]) ?? 'No pudimos borrar la boda. Intenta de nuevo.')
    }
    navigate('/weddings', { replace: true })
  }

  return (
    <>
      <p className="delete-wedding-row">
        <button
          type="button"
          className="link danger-link"
          onClick={() => {
            setTyped('')
            setError(null)
            setOpen(true)
          }}
        >
          Borrar esta boda
        </button>
      </p>
      <Modal open={open} onClose={() => setOpen(false)} title="¿Borrar esta boda?" subtitle={wedding.name}>
        <form onSubmit={submit} className="modal-form">
          <div className="modal-body">
            <p>
              Se borra todo: gastos y pagos, invitados, mesas, la invitación, la luna de miel, los documentos y las
              fotos del día de la boda.{' '}
              {access.role === 'couple' && wedding.planner_id ? 'Su planner también pierde el acceso. ' : ''}
              No se puede deshacer.
            </p>
            <label>
              <span>
                Para confirmar, escribe <strong>{wedding.name}</strong>
              </span>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-autofocus />
            </label>
            {error && <p className="error">{error}</p>}
          </div>
          <footer className="modal-foot">
            <button type="button" className="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="danger" disabled={!matches || busy}>
              {busy ? 'Borrando...' : 'Borrar boda'}
            </button>
          </footer>
        </form>
      </Modal>
    </>
  )
}
