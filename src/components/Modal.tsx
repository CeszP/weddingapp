import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

type Props = {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
}

// Modal basado en <dialog> nativo: Esc cierra, el foco queda dentro, clic en el fondo cierra.
// El foco inicial va al campo con data-autofocus o, si no hay, al primer campo.
export default function Modal({ open, onClose, title, subtitle, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const downOnBackdrop = useRef(false)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      const first =
        dialog.querySelector<HTMLElement>('[data-autofocus]') ??
        dialog.querySelector<HTMLElement>('.modal-body input, .modal-body select')
      first?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="modal"
      // En React el evento close de un modal anidado (p. ej. una confirmación) sube al de afuera:
      // solo se atiende el propio
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      // Solo cierra si el clic empezó y terminó en el fondo: al seleccionar texto en un campo y soltar
      // afuera, el navegador manda el clic al fondo y no debe cerrarse
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && downOnBackdrop.current) onClose()
        downOnBackdrop.current = false
      }}
    >
      <div className="modal-panel">
        <header className="modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p className="modal-sub">{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </header>
        {open && children}
      </div>
    </dialog>
  )
}
