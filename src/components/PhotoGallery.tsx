import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Target, Trash2, X } from 'lucide-react'
import { downloadPhoto, photoUrl } from '../lib/day'
import type { DayPhoto } from '../lib/day'

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })

// Cuadrícula de fotos; al tocar una se abre en grande (con flechas, deslizar, descargar y quitar)
export default function PhotoGallery({
  photos,
  label,
  canRemove,
  onRemove,
}: {
  photos: DayPhoto[]
  /** Para el nombre del archivo al descargar, p. ej. "Ana y Luis" */
  label: string
  canRemove: (p: DayPhoto) => boolean
  /** Devuelve un mensaje si no se pudo */
  onRemove: (p: DayPhoto) => Promise<string | null>
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const index = photos.findIndex((p) => p.id === openId)
  const current = index >= 0 ? photos[index] : null

  return (
    <>
      <ul className="photo-grid">
        {photos.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpenId(p.id)} aria-label={`Foto de ${p.guest_name}`}>
              <img
                src={photoUrl(p.path)}
                alt=""
                loading="lazy"
                width={p.width ?? undefined}
                height={p.height ?? undefined}
              />
              {p.mission && (
                <span className="photo-mission-badge" title={p.mission}>
                  <Target size={14} aria-hidden />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <PhotoViewer
        photo={current}
        label={label}
        hasPrev={index > 0}
        hasNext={index >= 0 && index < photos.length - 1}
        onPrev={() => index > 0 && setOpenId(photos[index - 1].id)}
        onNext={() => index < photos.length - 1 && setOpenId(photos[index + 1].id)}
        canRemove={current ? canRemove(current) : false}
        onRemove={async () => {
          if (!current) return null
          const next = photos[index + 1] ?? photos[index - 1] ?? null
          const err = await onRemove(current)
          if (!err) setOpenId(next?.id ?? null)
          return err
        }}
        onClose={() => setOpenId(null)}
      />
    </>
  )
}

function PhotoViewer(props: {
  photo: DayPhoto | null
  label: string
  hasPrev: boolean
  hasNext: boolean
  onPrev: () => void
  onNext: () => void
  canRemove: boolean
  onRemove: () => Promise<string | null>
  onClose: () => void
}) {
  const { photo, label, hasPrev, hasNext, onPrev, onNext, canRemove, onRemove, onClose } = props
  const ref = useRef<HTMLDialogElement>(null)
  const touchX = useRef<number | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (photo && !d.open) d.showModal()
    if (!photo && d.open) d.close()
  }, [photo])

  // Al cambiar de foto se olvida la confirmación pendiente
  const [shownId, setShownId] = useState<string | null>(null)
  if ((photo?.id ?? null) !== shownId) {
    setShownId(photo?.id ?? null)
    setConfirming(false)
    setError(null)
  }

  async function remove() {
    setBusy(true)
    const err = await onRemove()
    setBusy(false)
    if (err) setError(err)
    else setConfirming(false)
  }

  return (
    <dialog
      ref={ref}
      className="photo-viewer"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onPrev()
        if (e.key === 'ArrowRight') onNext()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      aria-label="Foto"
    >
      {photo && (
        <>
          <header className="photo-viewer-bar">
            <span>
              <strong>{photo.guest_name}</strong>
              <small>{timeOf(photo.created_at)}</small>
              {photo.mission && (
                <small className="photo-viewer-mission">
                  <Target size={12} aria-hidden /> Misión: {photo.mission}
                </small>
              )}
            </span>
            <button
              type="button"
              className="photo-viewer-btn"
              onClick={() => downloadPhoto(photo, label)}
              aria-label="Descargar"
            >
              <Download size={20} />
            </button>
            {canRemove && (
              <button
                type="button"
                className="photo-viewer-btn"
                onClick={() => setConfirming(true)}
                aria-label="Quitar foto"
              >
                <Trash2 size={20} />
              </button>
            )}
            <button type="button" className="photo-viewer-btn" onClick={onClose} aria-label="Cerrar">
              <X size={22} />
            </button>
          </header>

          <div
            className="photo-viewer-stage"
            onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              if (touchX.current === null) return
              const dx = e.changedTouches[0].clientX - touchX.current
              touchX.current = null
              if (dx > 50) onPrev()
              if (dx < -50) onNext()
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose()
            }}
          >
            <img src={photoUrl(photo.path)} alt={`Foto de ${photo.guest_name}`} />
            {hasPrev && (
              <button type="button" className="photo-viewer-nav prev" onClick={onPrev} aria-label="Anterior">
                <ChevronLeft size={28} />
              </button>
            )}
            {hasNext && (
              <button type="button" className="photo-viewer-nav next" onClick={onNext} aria-label="Siguiente">
                <ChevronRight size={28} />
              </button>
            )}
          </div>

          {(confirming || error) && (
            <footer className="photo-viewer-confirm">
              {error ? (
                <span>{error}</span>
              ) : (
                <>
                  <span>¿Quitar esta foto de la galería?</span>
                  <button type="button" className="secondary" onClick={() => setConfirming(false)} disabled={busy}>
                    Cancelar
                  </button>
                  <button type="button" className="danger" onClick={remove} disabled={busy}>
                    {busy ? 'Quitando...' : 'Quitar'}
                  </button>
                </>
              )}
            </footer>
          )}
        </>
      )}
    </dialog>
  )
}
