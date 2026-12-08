import type { FormEvent, ReactNode } from 'react'
import Modal from './Modal'

type Props = {
  open: boolean
  title: string
  subtitle?: string
  children: ReactNode
  confirmLabel: string
  /** Acción destructiva: botón en rojo y el foco inicial en "Cancelar" */
  danger?: boolean
  busy?: boolean
  error?: string | null
  onConfirm: () => void
  onClose: () => void
}

// Confirmación con el mismo estilo de la app (en lugar del confirm() del navegador)
export default function ConfirmDialog(props: Props) {
  const { open, title, subtitle, children, confirmLabel, danger, busy, error, onConfirm, onClose } = props

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    onConfirm()
  }

  return (
    <Modal open={open} onClose={onClose} title={title} subtitle={subtitle}>
      <form onSubmit={handleSubmit} className="modal-form">
        <div className="modal-body confirm-body">
          {children}
          {error && <p className="error">{error}</p>}
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={onClose} data-autofocus={danger || undefined}>
            Cancelar
          </button>
          <button type="submit" className={danger ? 'danger' : undefined} disabled={busy}>
            {busy ? 'Guardando...' : confirmLabel}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
