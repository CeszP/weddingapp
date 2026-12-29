import { useEffect, useState } from 'react'
import { Download, ExternalLink } from 'lucide-react'
import Modal from './Modal'
import { VIEW_DOC_EVENT, documentUrl, kindLabels } from '../lib/documents'
import type { Attachment, AttachmentKind } from '../lib/documents'

// Visor de contratos, recibos y comprobantes dentro de la app: se cierra con la X o Esc y la
// persona sigue donde estaba. Fotos y PDF se ven aquí; además se pueden descargar o abrir aparte.
export default function DocumentViewer() {
  const [doc, setDoc] = useState<Attachment | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onView = (e: Event) => {
      const a = (e as CustomEvent<Attachment>).detail
      setDoc(a)
      setUrl(null)
      setError(null)
      documentUrl(a).then((u) => (u ? setUrl(u) : setError('No pudimos abrir el archivo. Intenta de nuevo.')))
    }
    window.addEventListener(VIEW_DOC_EVENT, onView)
    return () => window.removeEventListener(VIEW_DOC_EVENT, onView)
  }, [])

  async function download() {
    if (!doc) return
    const u = await documentUrl(doc, true)
    if (u)
      window.location.assign(u) // con "download" el navegador lo guarda y no sale de la app
    else setError('No pudimos descargar el archivo. Intenta de nuevo.')
  }

  const isImage = doc?.mime?.startsWith('image/')
  const isPdf = doc?.mime === 'application/pdf' || doc?.path.endsWith('.pdf')

  return (
    <Modal
      open={doc !== null}
      onClose={() => setDoc(null)}
      title={doc?.name ?? 'Documento'}
      subtitle={doc ? (kindLabels[doc.kind as AttachmentKind] ?? undefined) : undefined}
    >
      <div className="modal-body doc-viewer">
        {error && <p className="error">{error}</p>}
        {!url && !error && <p className="page-loading">Abriendo...</p>}
        {url && isImage && <img src={url} alt={doc?.name ?? ''} className="doc-viewer-image" />}
        {url && isPdf && <iframe src={url} title={doc?.name ?? 'Documento'} className="doc-viewer-frame" />}
        {url && !isImage && !isPdf && <p className="empty-hint">Este archivo no se puede ver aquí; descárgalo.</p>}
      </div>
      <footer className="modal-foot doc-viewer-foot">
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className="button-link secondary-link btn-icon">
            <ExternalLink size={16} aria-hidden /> Abrir aparte
          </a>
        )}
        <button type="button" className="secondary btn-icon" onClick={download} disabled={!url}>
          <Download size={16} aria-hidden /> Descargar
        </button>
        <button type="button" onClick={() => setDoc(null)}>
          Cerrar
        </button>
      </footer>
    </Modal>
  )
}
