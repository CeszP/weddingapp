import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Eye, ImagePlus, Lock, Sparkles, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { asGifts, asItinerary, compressImage, COVERS_BUCKET, coverUrl } from '../lib/invitation'
import type { Gift, InvitationDetails, ItineraryItem } from '../lib/invitation'
import InvitationView from '../components/InvitationView'
import { formatLongDate } from '../lib/dates'
import { asTemplate, loadTemplateFonts, templates } from '../lib/templates'
import type { TemplateId } from '../lib/templates'
import { billingErrorMessage, premiumPriceLabel } from '../lib/billing'
import { PaymentBanner, PremiumDialog, usePaymentReturn } from '../components/Premium'
import type { WeddingContext } from './WeddingLayout'

type Form = {
  template: TemplateId
  cover_path: string | null
  message: string
  ceremony_name: string
  ceremony_address: string
  ceremony_time: string
  ceremony_map_url: string
  reception_name: string
  reception_address: string
  reception_time: string
  reception_map_url: string
  dress_code: string
  rsvp_deadline: string
  gifts_note: string
  gifts: Gift[]
  itinerary: ItineraryItem[]
}

const emptyForm: Form = {
  template: 'clasica',
  cover_path: null,
  message: '',
  ceremony_name: '',
  ceremony_address: '',
  ceremony_time: '',
  ceremony_map_url: '',
  reception_name: '',
  reception_address: '',
  reception_time: '',
  reception_map_url: '',
  dress_code: '',
  rsvp_deadline: '',
  gifts_note: '',
  gifts: [],
  itinerary: [],
}

function toForm(d: InvitationDetails): Form {
  return {
    template: asTemplate(d.template),
    cover_path: d.cover_path,
    message: d.message ?? '',
    ceremony_name: d.ceremony_name ?? '',
    ceremony_address: d.ceremony_address ?? '',
    ceremony_time: d.ceremony_time?.slice(0, 5) ?? '',
    ceremony_map_url: d.ceremony_map_url ?? '',
    reception_name: d.reception_name ?? '',
    reception_address: d.reception_address ?? '',
    reception_time: d.reception_time?.slice(0, 5) ?? '',
    reception_map_url: d.reception_map_url ?? '',
    dress_code: d.dress_code ?? '',
    rsvp_deadline: d.rsvp_deadline ?? '',
    gifts_note: d.gifts_note ?? '',
    gifts: asGifts(d.gifts),
    itinerary: asItinerary(d.itinerary),
  }
}

// Texto vacío → null, para no guardar cadenas vacías
const orNull = (s: string) => s.trim() || null

function toRow(f: Form, weddingId: string) {
  return {
    wedding_id: weddingId,
    template: f.template,
    cover_path: f.cover_path,
    message: orNull(f.message),
    ceremony_name: orNull(f.ceremony_name),
    ceremony_address: orNull(f.ceremony_address),
    ceremony_time: orNull(f.ceremony_time),
    ceremony_map_url: orNull(f.ceremony_map_url),
    reception_name: orNull(f.reception_name),
    reception_address: orNull(f.reception_address),
    reception_time: orNull(f.reception_time),
    reception_map_url: orNull(f.reception_map_url),
    dress_code: orNull(f.dress_code),
    rsvp_deadline: orNull(f.rsvp_deadline),
    gifts_note: orNull(f.gifts_note),
    gifts: f.gifts.filter((g) => g.label.trim()).map((g) => ({ label: g.label.trim(), url: g.url.trim() })),
    itinerary: f.itinerary.filter((i) => i.label.trim()).sort((a, b) => a.time.localeCompare(b.time)),
    updated_at: new Date().toISOString(),
  }
}

export default function InvitationEditor() {
  const { wedding, access, reloadWedding } = useOutletContext<WeddingContext>()
  // La plantilla guardada se respeta aunque sea premium (p. ej. si el planner dejó la boda)
  const [savedTemplate, setSavedTemplate] = useState<TemplateId>('clasica')
  const [showPremium, setShowPremium] = useState(false)
  const payment = usePaymentReturn(access.premium, reloadWedding)
  // Al volver de pagar, la plantilla que habían elegido sigue elegida
  const [searchParams] = useSearchParams()
  const chosen = searchParams.get('plantilla')
  const [form, setForm] = useState<Form | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Las muestras del selector necesitan las fuentes de todas las plantillas
  useEffect(() => templates.forEach((t) => loadTemplateFonts(t.id)), [])

  useEffect(() => {
    let cancelled = false
    supabase
      .from('invitation_details')
      .select('*')
      .eq('wedding_id', wedding.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) return setError(error.message)
        const loaded = data ? toForm(data) : emptyForm
        setForm(chosen ? { ...loaded, template: asTemplate(chosen) } : loaded)
        setSavedTemplate(asTemplate(data?.template))
      })
    return () => {
      cancelled = true
    }
  }, [wedding.id])

  if (!form) return error ? <p className="error">{error}</p> : <p className="page-loading">Cargando...</p>

  const f = form
  const isPremiumTemplate = (id: TemplateId) => id !== 'clasica'
  const needsPremium = !access.premium && isPremiumTemplate(f.template) && f.template !== savedTemplate
  const set = (patch: Partial<Form>) => {
    setForm({ ...f, ...patch })
  }
  const field = (key: keyof Form) => ({
    value: f[key] as string,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [key]: e.target.value }),
  })

  async function pickCover(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setUploading(true)
    try {
      const blob = await compressImage(file)
      const path = `${wedding.id}/${Date.now()}.webp`
      const { error } = await supabase.storage.from(COVERS_BUCKET).upload(path, blob, { contentType: 'image/webp' })
      if (error) throw error
      set({ cover_path: path })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la foto')
    }
    setUploading(false)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (needsPremium) return setShowPremium(true)
    setSaving(true)
    const { error } = await supabase.from('invitation_details').upsert(toRow(f, wedding.id))
    setSaving(false)
    if (error) return setError(billingErrorMessage(error.message))
    setSavedTemplate(f.template)
    // Toda foto de la boda que no sea la portada guardada sobra (la anterior, o las que se
    // subieron sin guardar): se borran para no ocupar espacio
    const { data: files } = await supabase.storage.from(COVERS_BUCKET).list(wedding.id)
    const unused = (files ?? []).map((o) => `${wedding.id}/${o.name}`).filter((p) => p !== f.cover_path)
    if (unused.length) await supabase.storage.from(COVERS_BUCKET).remove(unused)
    // De regreso a Invitados, con el aviso de que ya se guardó
    navigate(`/weddings/${wedding.id}/invitados`, {
      state: { notice: 'Invitación guardada. Las familias ya ven los cambios.' },
    })
  }

  if (previewing) {
    return (
      <div className="invitation-preview">
        <div className="preview-bar">
          <span>
            Vista previa · así la verá cada familia
            {needsPremium && ' · plantilla Premium'}
          </span>
          <button type="button" className="secondary" onClick={() => setPreviewing(false)}>
            Volver a editar
          </button>
        </div>
        <InvitationView
          weddingName={wedding.name}
          eventDate={wedding.event_date}
          details={toRow(f, wedding.id)}
          cover={coverUrl(f.cover_path)}
          groupName="Familia de ejemplo"
          passes={2}
        >
          <section className="invitation-section rsvp">
            <h2>Confirma tu asistencia</h2>
            <p className="rsvp-note">Aquí cada familia marca quiénes asistirán.</p>
          </section>
        </InvitationView>
      </div>
    )
  }

  const cover = coverUrl(f.cover_path)

  return (
    <form className="invitation-editor" onSubmit={save}>
      <div className="page-head">
        <Link to=".." relative="path" className="button-link secondary-link btn-icon">
          <ArrowLeft size={18} aria-hidden /> Invitados
        </Link>
        <button type="button" className="secondary btn-icon" onClick={() => setPreviewing(true)}>
          <Eye size={18} /> Vista previa
        </button>
      </div>

      <PaymentBanner state={payment.state} done="Premium ya está activo." onDismiss={payment.dismiss} />

      <fieldset>
        <legend>Diseño</legend>
        <div className="template-picker" role="radiogroup" aria-label="Diseño de la invitación">
          {templates.map((t) => (
            <label key={t.id} className="template-option">
              <input
                type="radio"
                name="template"
                value={t.id}
                checked={f.template === t.id}
                onChange={() => set({ template: t.id })}
              />
              <span className={`template-sample tpl-${t.id}`} aria-hidden>
                <span className="sample-names">{wedding.name}</span>
                <span className="invitation-ornament" />
                <span className="sample-date">
                  {wedding.event_date ? formatLongDate(wedding.event_date) : 'Fecha de la boda'}
                </span>
              </span>
              <span className="template-option-label">
                <strong>
                  {t.name}
                  {!access.premium && isPremiumTemplate(t.id) && t.id !== savedTemplate && (
                    <span className="badge badge-premium">
                      <Lock size={11} aria-hidden /> Premium
                    </span>
                  )}
                </strong>
                {t.description}
              </span>
            </label>
          ))}
        </div>
        {needsPremium && (
          <div className="premium-note">
            <p>
              <strong>{templates.find((t) => t.id === f.template)?.name}</strong> es Premium. Pruébala en la vista
              previa; para usarla en su invitación, desbloquéenla con un pago único de {premiumPriceLabel}.
            </p>
            <button type="button" className="btn-icon" onClick={() => setShowPremium(true)}>
              <Sparkles size={16} /> Desbloquear Premium
            </button>
          </div>
        )}
      </fieldset>

      <PremiumDialog
        open={showPremium}
        weddingId={wedding.id}
        returnPath={`/weddings/${wedding.id}/invitados/invitacion?plantilla=${f.template}`}
        onClose={() => setShowPremium(false)}
      />

      <fieldset>
        <legend>Portada</legend>
        <div className="cover-field">
          {cover ? (
            <img src={cover} alt="Portada de la invitación" className="cover-thumb" />
          ) : (
            <div className="cover-thumb cover-thumb-empty" aria-hidden>
              <ImagePlus size={28} />
            </div>
          )}
          <div className="cover-actions">
            <p className="field-hint">Una foto de ustedes. Se ajusta sola para que cargue rápido.</p>
            <div className="inline-actions">
              <button
                type="button"
                className="secondary btn-icon"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
              >
                <ImagePlus size={16} /> {uploading ? 'Subiendo...' : cover ? 'Cambiar foto' : 'Subir foto'}
              </button>
              {cover && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => set({ cover_path: null })}
                  title="Quitar foto"
                >
                  <Trash2 size={18} />
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickCover} />
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>Mensaje</legend>
        <label>
          Unas palabras para sus invitados
          <textarea
            {...field('message')}
            rows={4}
            placeholder="Con la bendición de Dios y de nuestros padres, tenemos el honor de invitarles..."
          />
        </label>
      </fieldset>

      <fieldset>
        <legend>Ceremonia</legend>
        <div className="form-grid">
          <label>
            Lugar
            <input {...field('ceremony_name')} placeholder="Parroquia de San José" />
          </label>
          <label>
            Hora
            <input type="time" {...field('ceremony_time')} />
          </label>
          <label className="span-2">
            Dirección
            <input {...field('ceremony_address')} placeholder="Calle, número, colonia, ciudad" />
          </label>
          <label className="span-2">
            Link de Google Maps (opcional)
            <input type="url" {...field('ceremony_map_url')} placeholder="Si no lo pones, buscamos la dirección" />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Recepción</legend>
        <div className="form-grid">
          <label>
            Lugar
            <input {...field('reception_name')} placeholder="Jardín Los Olivos" />
          </label>
          <label>
            Hora
            <input type="time" {...field('reception_time')} />
          </label>
          <label className="span-2">
            Dirección
            <input {...field('reception_address')} placeholder="Calle, número, colonia, ciudad" />
          </label>
          <label className="span-2">
            Link de Google Maps (opcional)
            <input type="url" {...field('reception_map_url')} placeholder="Si no lo pones, buscamos la dirección" />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Itinerario (opcional)</legend>
        {f.itinerary.map((it, i) => (
          <div key={i} className="pair-row">
            <input
              type="time"
              value={it.time}
              onChange={(e) =>
                set({ itinerary: f.itinerary.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)) })
              }
              aria-label={`Hora ${i + 1}`}
              required
            />
            <input
              value={it.label}
              onChange={(e) =>
                set({ itinerary: f.itinerary.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })
              }
              placeholder="Cena, primer baile, fiesta..."
              aria-label={`Momento ${i + 1}`}
              required
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={`Quitar momento ${i + 1}`}
              onClick={() => set({ itinerary: f.itinerary.filter((_, j) => j !== i) })}
            >
              <X size={18} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="link add-row"
          onClick={() => set({ itinerary: [...f.itinerary, { time: '', label: '' }] })}
        >
          + Agregar momento
        </button>
      </fieldset>

      <fieldset>
        <legend>Detalles</legend>
        <div className="form-grid">
          <label>
            Código de vestimenta
            <input {...field('dress_code')} placeholder="Formal, sin blanco" />
          </label>
          <label>
            Confirmar antes del
            <input type="date" {...field('rsvp_deadline')} max={wedding.event_date ?? undefined} />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Mesa de regalos (opcional)</legend>
        <label>
          Nota
          <textarea
            {...field('gifts_note')}
            rows={2}
            placeholder="Lluvia de sobres, o los datos para una transferencia"
          />
        </label>
        {f.gifts.map((g, i) => (
          <div key={i} className="pair-row gift-row">
            <input
              value={g.label}
              onChange={(e) => set({ gifts: f.gifts.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
              placeholder="Liverpool"
              aria-label={`Tienda ${i + 1}`}
              required
            />
            <input
              type="url"
              value={g.url}
              onChange={(e) => set({ gifts: f.gifts.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
              placeholder="https://... (link a su mesa)"
              aria-label={`Link de la mesa ${i + 1}`}
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={`Quitar mesa ${i + 1}`}
              onClick={() => set({ gifts: f.gifts.filter((_, j) => j !== i) })}
            >
              <X size={18} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="link add-row"
          onClick={() => set({ gifts: [...f.gifts, { label: '', url: '' }] })}
        >
          + Agregar mesa de regalos
        </button>
      </fieldset>

      <div className="editor-foot">
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving || uploading}>
          {saving ? 'Guardando...' : 'Guardar invitación'}
        </button>
      </div>
    </form>
  )
}
