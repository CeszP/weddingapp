import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import QRCode from 'qrcode'
import { Copy, Download, ExternalLink, Images, QrCode, RefreshCw, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { dayLink, removePhoto, subscribeDay } from '../lib/day'
import type { DayPhoto } from '../lib/day'
import PhotoGallery from '../components/PhotoGallery'
import ConfirmDialog from '../components/ConfirmDialog'
import SpyAdmin from '../components/SpyAdmin'
import { PaymentBanner, PremiumDialog, usePaymentReturn } from '../components/Premium'
import type { WeddingContext } from './WeddingLayout'

// /weddings/:id/dia — el QR para las mesas y la galería de fotos de los invitados
export default function WeddingDay() {
  const { wedding, access, reloadWedding } = useOutletContext<WeddingContext>()
  const [photos, setPhotos] = useState<DayPhoto[]>([])
  const [tick, setTick] = useState(0)
  const [qr, setQr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Se ve el cambio al momento; se suelta cuando la boda recargada ya lo trae
  const [pendingOpen, setPendingOpen] = useState<boolean | null>(null)
  if (pendingOpen !== null && pendingOpen === wedding.day_open) setPendingOpen(null)
  const dayOpen = pendingOpen ?? wedding.day_open
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [showPremium, setShowPremium] = useState(false)
  const payment = usePaymentReturn(access.premium, reloadWedding)
  const token = wedding.day_token
  const link = token ? dayLink(token) : null
  // Las fotos y el juego los manejan la pareja y el planner por igual (también en bodas con planner)
  const canManage = access.role === 'couple' || access.canManage

  const loadPhotos = useCallback(async () => {
    const { data } = await supabase
      .from('wedding_photos')
      .select('id, path, guest_name, width, height, created_at, spy_missions(text)')
      .eq('wedding_id', wedding.id)
      .eq('removed', false)
      .order('created_at', { ascending: false })
    if (data) setPhotos(data.map(({ spy_missions, ...p }) => ({ ...p, mission: spy_missions?.text ?? null })))
    setTick((t) => t + 1)
  }, [wedding.id])

  useEffect(() => {
    loadPhotos()
    // Respaldo por si se perdió algún aviso en vivo
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') loadPhotos()
    }, 60000)
    return () => clearInterval(t)
  }, [loadPhotos])

  // En vivo: fotos que suben o quitan los invitados y puntos del juego (el ranking se recarga con tick).
  // Lo que cambia la otra persona (abrir fotos, el juego, el link) llega al recargarse la boda.
  useEffect(() => {
    if (!token) return
    return subscribeDay(token, (what) => {
      if (what.has('photos') || what.has('spy')) loadPhotos()
    })
  }, [token, loadPhotos])

  // QR grande (para imprimir nítido) como imagen
  useEffect(() => {
    if (!link) return setQr(null)
    QRCode.toDataURL(link, { width: 1024, margin: 2, errorCorrectionLevel: 'M' }).then(setQr)
  }, [link])

  async function setOpen(open: boolean) {
    setError(null)
    setBusy(true)
    setPendingOpen(open)
    const { error } = await supabase.rpc('set_day_open', { p_wedding: wedding.id, p_open: open })
    setBusy(false)
    if (error) {
      setPendingOpen(null)
      if (error.message.includes('premium_required')) return setShowPremium(true)
      return setError('No pudimos guardar el cambio. Intenta de nuevo.')
    }
    reloadWedding()
  }

  async function resetLink() {
    setBusy(true)
    const { error } = await supabase.rpc('reset_day_token', { p_wedding: wedding.id })
    setBusy(false)
    if (error) return setError('No pudimos cambiar el link.')
    setResetting(false)
    reloadWedding()
  }

  async function copy() {
    if (!link) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  function downloadQr() {
    if (!qr) return
    const a = document.createElement('a')
    a.href = qr
    a.download = `QR fotos - ${wedding.name}.png`
    a.click()
  }

  return (
    <div className="day-admin">
      <PaymentBanner state={payment.state} done="Premium ya está activo." onDismiss={payment.dismiss} />
      {error && <p className="error">{error}</p>}

      <section className="card day-qr-card">
        <div className="day-qr-text">
          <h3>
            <QrCode size={20} aria-hidden /> Fotos de sus invitados
          </h3>
          <p className="card-caption">
            Pongan este QR en las mesas. Sus invitados lo escanean, escriben su nombre (sin registrarse) y suben sus
            fotos a una galería que todos pueden ver.
          </p>

          {!access.premium ? (
            <div className="day-premium">
              <p>
                <Sparkles size={16} aria-hidden /> Las fotos del día de la boda son parte de Premium.
              </p>
              <button type="button" onClick={() => setShowPremium(true)}>
                Ver Premium
              </button>
            </div>
          ) : (
            <>
              {canManage && (
                <div className="check-row">
                  <input
                    id="day-open"
                    type="checkbox"
                    checked={dayOpen}
                    disabled={busy}
                    onChange={(e) => setOpen(e.target.checked)}
                  />
                  <div>
                    <label htmlFor="day-open">Recibir fotos de los invitados</label>
                    <small>
                      {dayOpen
                        ? 'Abierto: cualquiera con el QR puede subir fotos.'
                        : token
                          ? 'Cerrado: ya no se suben fotos, pero la galería se sigue viendo con el QR.'
                          : 'Actívalo para crear su QR.'}
                    </small>
                  </div>
                </div>
              )}
              {link && (
                <div className="day-link-actions">
                  <button type="button" className="secondary btn-icon" onClick={copy}>
                    <Copy size={16} /> {copied ? '¡Copiado!' : 'Copiar link'}
                  </button>
                  <a className="button-link secondary-link btn-icon" href={link} target="_blank" rel="noreferrer">
                    <ExternalLink size={16} /> Abrir como invitado
                  </a>
                  <button type="button" className="secondary btn-icon" onClick={downloadQr} disabled={!qr}>
                    <Download size={16} /> Descargar QR
                  </button>
                  {canManage && (
                    <button type="button" className="link" onClick={() => setResetting(true)}>
                      <RefreshCw size={14} aria-hidden /> Cambiar link
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        {qr && access.premium && (
          <figure className="day-qr">
            <img src={qr} alt="Código QR para subir fotos" />
            <figcaption>Escanea para compartir tus fotos</figcaption>
          </figure>
        )}
      </section>

      {access.premium && (
        <SpyAdmin
          weddingId={wedding.id}
          spyOpen={wedding.spy_open}
          dayOpen={dayOpen}
          canManage={canManage}
          refreshKey={tick}
          onChanged={() => {
            reloadWedding()
            loadPhotos()
          }}
        />
      )}

      <section className="day-admin-gallery">
        <div className="day-gallery-head">
          <h3>
            <Images size={18} aria-hidden /> {photos.length} {photos.length === 1 ? 'foto' : 'fotos'}
          </h3>
          {photos.length > 0 && (
            <span className="card-caption">
              De {new Set(photos.map((p) => p.guest_name.trim().toLowerCase())).size} invitados
            </span>
          )}
        </div>
        {photos.length === 0 ? (
          <p className="empty-hint">Aquí aparecerán las fotos que suban sus invitados.</p>
        ) : (
          <PhotoGallery
            photos={photos}
            label={wedding.name}
            canRemove={() => true}
            onRemove={async (p) => {
              const err = await removePhoto(p)
              if (!err) {
                setPhotos((list) => list.filter((x) => x.id !== p.id))
                if (p.mission) setTick((t) => t + 1) // el ranking resta sus puntos
              }
              return err ? 'No pudimos quitar la foto.' : null
            }}
          />
        )}
      </section>

      <ConfirmDialog
        open={resetting}
        title="¿Cambiar el link?"
        confirmLabel="Cambiar link"
        danger
        busy={busy}
        onConfirm={resetLink}
        onClose={() => setResetting(false)}
      >
        <p>
          El QR actual deja de funcionar y tendrán que imprimir el nuevo. Las fotos que ya subieron se quedan en esta
          galería.
        </p>
      </ConfirmDialog>

      <PremiumDialog
        open={showPremium}
        weddingId={wedding.id}
        returnPath={`/weddings/${wedding.id}/dia`}
        onClose={() => setShowPremium(false)}
      />
    </div>
  )
}
