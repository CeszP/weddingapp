import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { FileText, Image, Paperclip, Trash2, Upload, X } from 'lucide-react'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'
import { ACCEPT, deleteDocuments, documentMeta, kindLabels, openDocument, uploadDocument } from '../lib/documents'
import type { Attachment, AttachmentKind } from '../lib/documents'

// Botón para elegir una foto o PDF; muestra el archivo elegido con opción de quitarlo
export function FilePicker({
  file,
  onChange,
  label,
}: {
  file: File | null
  onChange: (f: File | null) => void
  label: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="file-picker">
      <input
        ref={ref}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          onChange(e.target.files?.[0] ?? null)
          e.target.value = ''
        }}
      />
      {file ? (
        <div className="file-chosen">
          <Paperclip size={16} aria-hidden />
          <span>{file.name}</span>
          <button type="button" className="icon-btn" onClick={() => onChange(null)} aria-label="Quitar archivo">
            <X size={16} />
          </button>
        </div>
      ) : (
        <button type="button" className="secondary btn-icon" onClick={() => ref.current?.click()}>
          <Upload size={16} /> {label}
        </button>
      )}
    </div>
  )
}

function DocIcon({ a }: { a: Attachment }) {
  return a.mime === 'application/pdf' ? <FileText size={18} aria-hidden /> : <Image size={18} aria-hidden />
}

const newestFirst = (a: Attachment, b: Attachment) => b.created_at.localeCompare(a.created_at)

// Documentos de un gasto. Los contratos se guardan por versiones: la más reciente es la vigente.
export function ItemDocuments({
  weddingId,
  itemId,
  itemName,
  docs,
  defaultKind,
  onChanged,
  readOnly = false,
}: {
  weddingId: string
  itemId: string
  itemName: string
  docs: Attachment[]
  defaultKind: (hasContract: boolean) => AttachmentKind
  onChanged: () => void
  /** Solo abrir: el gasto es de otra persona (p. ej. del planner) */
  readOnly?: boolean
}) {
  const [uploadOpen, setUploadOpen] = useState(false)
  const [deleting, setDeleting] = useState<Attachment | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const contracts = docs.filter((a) => a.kind === 'contract').sort(newestFirst)
  const others = docs.filter((a) => a.kind !== 'contract').sort(newestFirst)

  async function open(a: Attachment) {
    setError(null)
    const err = await openDocument(a)
    if (err) setError(err)
  }

  async function handleDelete() {
    if (!deleting) return
    setBusy(true)
    const err = await deleteDocuments([deleting])
    setBusy(false)
    if (err) return setError(err)
    setDeleting(null)
    onChanged()
  }

  const row = (a: Attachment, title: string, opts: { current?: boolean; old?: boolean } = {}) => (
    <li key={a.id} className={`doc-row ${opts.old ? 'old' : ''}`}>
      <DocIcon a={a} />
      <button type="button" className="doc-open" onClick={() => open(a)} title="Abrir">
        <span className="doc-title">
          {title}
          {opts.current && <span className="badge badge-paid">Vigente</span>}
        </span>
        <span className="doc-meta">{[a.note, documentMeta(a)].filter(Boolean).join(' · ')}</span>
      </button>
      {!readOnly && (
        <button
          type="button"
          className="icon-btn"
          title="Borrar documento"
          onClick={() => {
            setError(null)
            setDeleting(a)
          }}
        >
          <Trash2 size={16} />
        </button>
      )}
    </li>
  )

  return (
    <div className="documents">
      <div className="payments-head">
        <h4>Documentos</h4>
        {!readOnly && (
          <button
            type="button"
            className="secondary btn-icon btn-sm"
            onClick={() => {
              setError(null)
              setUploadOpen(true)
            }}
          >
            <Upload size={16} /> Subir documento
          </button>
        )}
      </div>
      {docs.length === 0 ? (
        <p className="empty-hint">
          {readOnly ? 'Sin documentos.' : 'Sube el contrato, cotizaciones o recibos para tenerlos siempre a la mano.'}
        </p>
      ) : (
        <ul className="doc-list">
          {contracts.map((a, i) =>
            row(a, contracts.length > 1 ? `Contrato · versión ${contracts.length - i}` : 'Contrato', {
              current: contracts.length > 1 && i === 0,
              old: i > 0,
            }),
          )}
          {others.map((a) => row(a, a.payment_id ? 'Comprobante de pago' : kindLabels[a.kind as AttachmentKind]))}
        </ul>
      )}
      {error && !deleting && <p className="error">{error}</p>}

      <UploadDialog
        open={uploadOpen}
        weddingId={weddingId}
        itemId={itemId}
        itemName={itemName}
        contracts={contracts.length}
        defaultKind={defaultKind(contracts.length > 0)}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => {
          setUploadOpen(false)
          onChanged()
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="¿Borrar este documento?"
        subtitle={deleting?.name}
        confirmLabel="Sí, borrar"
        danger
        busy={busy}
        error={deleting ? error : null}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      >
        <p className="confirm-warning">El archivo se borra y no se puede recuperar.</p>
      </ConfirmDialog>
    </div>
  )
}

function UploadDialog(props: {
  open: boolean
  weddingId: string
  itemId: string
  itemName: string
  contracts: number
  defaultKind: AttachmentKind
  onClose: () => void
  onUploaded: () => void
}) {
  return (
    <Modal open={props.open} onClose={props.onClose} title="Subir documento" subtitle={props.itemName}>
      <UploadForm {...props} />
    </Modal>
  )
}

function UploadForm({
  weddingId,
  itemId,
  contracts,
  defaultKind,
  onClose,
  onUploaded,
}: Parameters<typeof UploadDialog>[0]) {
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<AttachmentKind>(defaultKind)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!file) return setError('Elige el archivo.')
    setError(null)
    setBusy(true)
    try {
      await uploadDocument(file, { weddingId, itemId, kind, note })
      onUploaded()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir el archivo.')
    }
    setBusy(false)
  }

  return (
    <form onSubmit={handleSubmit} className="modal-form">
      <div className="modal-body">
        <FilePicker file={file} onChange={setFile} label="Elegir foto o PDF" />
        <div className="form-grid">
          <label>
            Tipo
            <select value={kind} onChange={(e) => setKind(e.target.value as AttachmentKind)}>
              {(Object.keys(kindLabels) as AttachmentKind[]).map((k) => (
                <option key={k} value={k}>
                  {kindLabels[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Nota
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={kind === 'contract' ? 'Ej. firmado, con cambios' : 'Opcional'}
              maxLength={120}
            />
          </label>
        </div>
        {kind === 'contract' && contracts > 0 && (
          <p className="field-hint">
            Se guarda como la versión {contracts + 1} y queda como vigente. Las anteriores se conservan.
          </p>
        )}
        <p className="field-hint">Fotos o PDF de hasta 10 MB. Las fotos se reducen para ocupar menos espacio.</p>
        {error && <p className="error">{error}</p>}
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onClose}>
          Cancelar
        </button>
        <button type="submit" disabled={busy || !file}>
          {busy ? 'Subiendo...' : 'Subir'}
        </button>
      </footer>
    </form>
  )
}

// Comprobante dentro del formulario de un pago: los que ya tiene (se pueden quitar al guardar)
// y uno nuevo para subir
export function ReceiptField({
  existing,
  removing,
  onToggleRemove,
  file,
  onFile,
  required = false,
}: {
  required?: boolean
  existing: Attachment[]
  removing: Set<string>
  onToggleRemove: (id: string) => void
  file: File | null
  onFile: (f: File | null) => void
}) {
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="receipt-field">
      <span className="field-label">{required ? 'Comprobante (obligatorio)' : 'Comprobante (opcional)'}</span>
      {required && (
        <p className="hint">Tu planner necesita el comprobante para confirmar que este servicio se está pagando.</p>
      )}
      {existing.length > 0 && (
        <ul className="doc-list">
          {existing.map((a) => {
            const gone = removing.has(a.id)
            return (
              <li key={a.id} className={`doc-row ${gone ? 'removing' : ''}`}>
                <DocIcon a={a} />
                <button
                  type="button"
                  className="doc-open"
                  onClick={async () => setError(await openDocument(a))}
                  title="Abrir"
                  disabled={gone}
                >
                  <span className="doc-title">{a.name}</span>
                  <span className="doc-meta">{gone ? 'Se quitará al guardar' : documentMeta(a)}</span>
                </button>
                {gone ? (
                  <button type="button" className="link" onClick={() => onToggleRemove(a.id)}>
                    Deshacer
                  </button>
                ) : (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Quitar comprobante"
                    onClick={() => onToggleRemove(a.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <FilePicker
        file={file}
        onChange={onFile}
        label={existing.length ? 'Agregar otro' : 'Subir foto del ticket o PDF'}
      />
      {error && <p className="error">{error}</p>}
    </div>
  )
}
