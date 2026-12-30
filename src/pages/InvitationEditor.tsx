import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties, FormEvent } from 'react'
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowUp, Eye, ImagePlus, Lock, Sparkles, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  asGifts,
  asItinerary,
  asPaths,
  compressImage,
  COVERS_BUCKET,
  coverUrl,
  MAX_GALLERY,
  MONOGRAM_TYPES,
  prepareMonogram,
} from '../lib/invitation'
import type { Gift, InvitationDetails, ItineraryItem } from '../lib/invitation'
import InvitationView from '../components/InvitationView'
import PrivateNote from '../components/PrivateNote'
import { formatLongDate } from '../lib/dates'
import { asTemplate, covers, fonts, getTemplate, loadFont, templates } from '../lib/templates'
import type { CoverId, FontId, TemplateId } from '../lib/templates'
import {
  asDesign,
  designRow,
  effectiveCover,
  effectiveFont,
  emptyDesign,
  featureLabel,
  initials,
  premiumFeatures,
  monograms,
  sectionNames,
} from '../lib/design'
import type { Design, Divider, SectionId } from '../lib/design'
import { isOrnament, ornaments, ornamentVars } from '../lib/ornaments'
import { billingErrorMessage, premiumPriceLabel } from '../lib/billing'
import { PaymentBanner, PremiumDialog, usePaymentReturn } from '../components/Premium'
import type { WeddingContext } from './WeddingLayout'

type Form = {
  template: TemplateId
  design: Design
  cover_path: string | null
  gallery: string[]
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
  hashtag: string
  gifts_note: string
  gifts: Gift[]
  itinerary: ItineraryItem[]
}

const emptyForm: Form = {
  template: 'clasica',
  design: emptyDesign,
  cover_path: null,
  gallery: [],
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
  hashtag: '',
  gifts_note: '',
  gifts: [],
  itinerary: [],
}

function toForm(d: InvitationDetails): Form {
  return {
    template: asTemplate(d.template),
    design: asDesign(d.design),
    cover_path: d.cover_path,
    gallery: asPaths(d.gallery),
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
    hashtag: d.hashtag ?? '',
    gifts_note: d.gifts_note ?? '',
    gifts: asGifts(d.gifts),
    itinerary: asItinerary(d.itinerary),
  }
}

// Texto vacío → null, para no guardar cadenas vacías
const orNull = (s: string) => s.trim() || null

// Topes de caracteres para que nada desborde la invitación
const LIMITS = {
  message: 600,
  gifts_note: 300,
  ceremony_name: 80,
  reception_name: 80,
  dress_code: 80,
  ceremony_address: 160,
  reception_address: 160,
  ceremony_map_url: 500,
  reception_map_url: 500,
  hashtag: 40,
}
const ITEM_LABEL_MAX = 80
const GIFT_LABEL_MAX = 40
const URL_MAX = 500

function hashtagValue(s: string) {
  const h = s.trim().replace(/\s+/g, '')
  return h ? (h.startsWith('#') ? h : `#${h}`) : null
}

function toRow(f: Form, weddingId: string) {
  return {
    wedding_id: weddingId,
    template: f.template,
    design: designRow(f.template, f.design),
    cover_path: f.cover_path,
    gallery: f.gallery,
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
    hashtag: hashtagValue(f.hashtag),
    gifts_note: orNull(f.gifts_note),
    gifts: f.gifts.filter((g) => g.label.trim()).map((g) => ({ label: g.label.trim(), url: g.url.trim() })),
    itinerary: f.itinerary.filter((i) => i.label.trim()).sort((a, b) => a.time.localeCompare(b.time)),
    updated_at: new Date().toISOString(),
  }
}

const dividers: { id: Divider; name: string; premium?: boolean }[] = [
  { id: 'template', name: 'De la plantilla' },
  { id: 'line', name: 'Línea' },
  { id: 'none', name: 'Ninguno' },
  ...ornaments.map((o) => ({ ...o, premium: true })),
]

// Plantillas cuyo separador es solo una línea
const lineOnlyTemplates: TemplateId[] = ['clasica', 'minimalista', 'moderna']

function PremiumBadge() {
  return (
    <span className="badge badge-premium">
      <Lock size={11} aria-hidden /> Premium
    </span>
  )
}

export default function InvitationEditor() {
  const { wedding, access, reloadWedding } = useOutletContext<WeddingContext>()
  // Lo Premium ya guardado se respeta aunque ya no haya Premium (p. ej. si el planner dejó la boda)
  const [savedFeatures, setSavedFeatures] = useState<string[]>([])
  const [showPremium, setShowPremium] = useState(false)
  const payment = usePaymentReturn(access.premium, reloadWedding)
  // Al volver de pagar, lo que habían elegido sigue elegido (borrador en esta pestaña)
  const draftKey = `invitation-draft:${wedding.id}`
  const [searchParams] = useSearchParams()
  const chosen = searchParams.get('plantilla')
  const [form, setForm] = useState<Form | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadingGallery, setUploadingGallery] = useState(false)
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const monogramRef = useRef<HTMLInputElement>(null)
  const [uploadingMonogram, setUploadingMonogram] = useState(false)

  // Las muestras de los selectores necesitan todas las fuentes
  useEffect(() => fonts.forEach((f) => loadFont(f.id)), [])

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
        let loaded = data ? toForm(data) : emptyForm
        const draft = sessionStorage.getItem(draftKey)
        if (draft) {
          sessionStorage.removeItem(draftKey)
          try {
            const parsed = JSON.parse(draft) as Form
            loaded = { ...loaded, ...parsed, template: asTemplate(parsed.template), design: asDesign(parsed.design) }
          } catch {
            // borrador dañado: se ignora
          }
        } else if (chosen) {
          loaded = { ...loaded, template: asTemplate(chosen) }
        }
        setForm(loaded)
        setSavedFeatures(
          data ? premiumFeatures(asTemplate(data.template), asDesign(data.design), asPaths(data.gallery)) : [],
        )
      })
    return () => {
      cancelled = true
    }
  }, [wedding.id])

  if (!form) return error ? <p className="error">{error}</p> : <p className="page-loading">Cargando...</p>

  const f = form
  const tpl = getTemplate(f.template)
  const font = effectiveFont(f.template, f.design)
  const coverLayout = effectiveCover(f.template, f.design)
  const locked = (feature: string) => !access.premium && !savedFeatures.includes(feature)
  const pending = premiumFeatures(f.template, f.design, f.gallery).filter(locked)
  const needsPremium = pending.length > 0

  const set = (patch: Partial<Form>) => setForm({ ...f, ...patch })
  const setDesign = (patch: Partial<Design>) => set({ design: { ...f.design, ...patch } })
  const field = (key: keyof Form) => ({
    value: f[key] as string,
    maxLength: LIMITS[key as keyof typeof LIMITS],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [key]: e.target.value }),
  })
  const counter = (key: 'message' | 'gifts_note') => {
    const n = (f[key] as string).length
    return (
      <span className={`char-count${n >= LIMITS[key] * 0.9 ? ' near' : ''}`} aria-live="polite">
        {n}/{LIMITS[key]}
      </span>
    )
  }

  // Otra plantilla: su paleta, letra, portada y adornos; lo demás (monograma, orden, sobre...) se queda
  function pickTemplate(id: TemplateId) {
    set({ template: id, design: { ...f.design, palette: 0, font: null, cover: null, divider: 'template' } })
  }

  function pickFont(id: FontId) {
    setDesign({ font: id === tpl.font ? null : id })
  }

  function pickCover(id: CoverId) {
    setDesign({ cover: id === tpl.cover ? null : id })
  }

  function move(id: SectionId, dir: -1 | 1) {
    const order = [...f.design.order]
    const i = order.indexOf(id)
    const j = i + dir
    if (j < 0 || j >= order.length) return
    ;[order[i], order[j]] = [order[j], order[i]]
    setDesign({ order })
  }

  // Deja solo lo gratis (o lo Premium que ya tenían guardado)
  function dropPremium() {
    const design = { ...f.design }
    let template = f.template
    if (locked(`template:${template}`) && tpl.premium) {
      template = 'clasica'
      Object.assign(design, { palette: 0, font: null, cover: null, divider: 'template' })
    }
    if (design.color && locked('color')) design.color = null
    if (design.font && locked(`font:${design.font}`)) design.font = null
    if (design.cover === 'full' && locked('cover:full')) design.cover = null
    if (design.envelope && locked('envelope')) design.envelope = false
    if (isOrnament(design.divider) && locked(`divider:${design.divider}`)) design.divider = 'template'
    if (locked(`monogram:${design.monogram}`) && monograms.some((m) => m.premium && m.id === design.monogram)) {
      design.monogram = 'circle'
    }
    set({ template, design, gallery: locked('gallery') ? [] : f.gallery })
  }

  function openPremium() {
    sessionStorage.setItem(draftKey, JSON.stringify(f))
    setShowPremium(true)
  }

  function closePremium() {
    sessionStorage.removeItem(draftKey)
    setShowPremium(false)
  }

  async function upload(file: File, prepared?: Blob) {
    const blob = prepared ?? (await compressImage(file))
    const path = `${wedding.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`
    const { error } = await supabase.storage.from(COVERS_BUCKET).upload(path, blob, { contentType: 'image/webp' })
    if (error) throw error
    return path
  }

  async function pickCoverPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setUploading(true)
    try {
      set({ cover_path: await upload(file) })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la foto')
    }
    setUploading(false)
  }

  async function pickMonogram(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setUploadingMonogram(true)
    try {
      const path = await upload(file, await prepareMonogram(file))
      setForm((cur) => (cur ? { ...cur, design: { ...cur.design, monogram: 'custom', monogramImage: path } } : cur))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir el monograma')
    }
    setUploadingMonogram(false)
  }

  async function pickGallery(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_GALLERY - f.gallery.length)
    e.target.value = ''
    if (!files.length) return
    setError(null)
    setUploadingGallery(true)
    const added: string[] = []
    try {
      for (const file of files) added.push(await upload(file))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir una foto')
    }
    setForm((cur) => (cur ? { ...cur, gallery: [...cur.gallery, ...added].slice(0, MAX_GALLERY) } : cur))
    setUploadingGallery(false)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (needsPremium) return openPremium()
    setSaving(true)
    const { error } = await supabase.from('invitation_details').upsert(toRow(f, wedding.id))
    setSaving(false)
    if (error) return setError(billingErrorMessage(error.message))
    setSavedFeatures(premiumFeatures(f.template, f.design, f.gallery))
    // Toda foto de la boda que no sea la portada o la galería guardadas sobra (las anteriores, o
    // las que se subieron sin guardar): se borran para no ocupar espacio
    const keep = new Set([f.cover_path, ...f.gallery, f.design.monogram === 'custom' ? f.design.monogramImage : null])
    const { data: files } = await supabase.storage.from(COVERS_BUCKET).list(wedding.id, { limit: 1000 })
    const unused = (files ?? []).map((o) => `${wedding.id}/${o.name}`).filter((p) => !keep.has(p))
    if (unused.length) await supabase.storage.from(COVERS_BUCKET).remove(unused)
    // De regreso a Invitados, con el aviso de que ya se guardó
    navigate(`/weddings/${wedding.id}/invitados`, {
      state: { notice: 'Invitación guardada. Las familias ya ven los cambios.' },
    })
  }

  const cover = coverUrl(f.cover_path)
  const preview = (
    <InvitationView
      weddingName={wedding.name}
      eventDate={wedding.event_date}
      details={toRow(f, wedding.id)}
      cover={coverLayout === 'none' ? null : cover}
      groupName="Familia de ejemplo"
      passes={2}
    >
      <section className="invitation-section rsvp">
        <h2>Confirma tu asistencia</h2>
        <p className="rsvp-note">Aquí cada familia marca quiénes asistirán.</p>
        <PrivateNote groupName="Familia de ejemplo" />
      </section>
    </InvitationView>
  )

  if (previewing) {
    return (
      <div className="invitation-preview">
        <div className="preview-bar">
          <span>
            Vista previa · así la verá cada familia
            {needsPremium && ' · usa Premium'}
          </span>
          <button type="button" className="secondary" onClick={() => setPreviewing(false)}>
            Volver a editar
          </button>
        </div>
        {preview}
      </div>
    )
  }

  const hasContent: Record<SectionId, boolean> = {
    ceremony: !!(f.ceremony_name || f.ceremony_address || f.ceremony_time),
    reception: !!(f.reception_name || f.reception_address || f.reception_time),
    itinerary: f.itinerary.some((i) => i.label.trim()),
    dress: !!f.dress_code.trim(),
    gifts: !!f.gifts_note.trim() || f.gifts.some((g) => g.label.trim()),
    gallery: f.gallery.length > 0,
    hashtag: !!f.hashtag.trim(),
  }

  return (
    <div className="invitation-editor-layout">
      <form className="invitation-editor" onSubmit={save}>
        <div className="page-head">
          <Link to=".." relative="path" className="button-link secondary-link btn-icon">
            <ArrowLeft size={18} aria-hidden /> Invitados
          </Link>
          <button type="button" className="secondary btn-icon preview-open" onClick={() => setPreviewing(true)}>
            <Eye size={18} /> Vista previa
          </button>
        </div>

        <PaymentBanner state={payment.state} done="Premium ya está activo." onDismiss={payment.dismiss} />

        <fieldset>
          <legend>Plantilla</legend>
          <div className="template-picker" role="radiogroup" aria-label="Plantilla de la invitación">
            {templates.map((t) => (
              <label key={t.id} className="template-option">
                <input
                  type="radio"
                  name="template"
                  value={t.id}
                  checked={f.template === t.id}
                  onChange={() => pickTemplate(t.id)}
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
                    {t.premium && locked(`template:${t.id}`) && <PremiumBadge />}
                    {t.isNew && <span className="badge badge-new">Nueva</span>}
                  </strong>
                  {t.description}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Colores</legend>
          <div className="choice-grid" role="radiogroup" aria-label="Paleta de colores">
            {tpl.palettes.map((p, i) => (
              <label key={p.name} className="choice">
                <input
                  type="radio"
                  name="palette"
                  checked={f.design.palette === i}
                  onChange={() => setDesign({ palette: i })}
                />
                <span className="swatches" aria-hidden>
                  <span className="swatch" style={{ background: p.bg }} />
                  <span className="swatch" style={{ background: p.accent }} />
                  <span className="swatch" style={{ background: p.gold }} />
                </span>
                <strong>{p.name}</strong>
              </label>
            ))}
          </div>
          <div className="custom-color">
            <label>
              <input
                type="color"
                value={f.design.color ?? tpl.palettes[f.design.palette]?.accent ?? '#c24e36'}
                onChange={(e) => setDesign({ color: e.target.value })}
              />
              Color propio
            </label>
            {locked('color') && <PremiumBadge />}
            <p className="field-hint">
              Para nombres, títulos y botones. Si no se lee bien sobre el fondo, lo ajustamos un poco.
            </p>
            {f.design.color && (
              <button type="button" className="secondary" onClick={() => setDesign({ color: null })}>
                Quitar
              </button>
            )}
          </div>
        </fieldset>

        <fieldset>
          <legend>Letra</legend>
          <div className="choice-grid" role="radiogroup" aria-label="Letra de la invitación">
            {fonts.map((ft) => (
              <label key={ft.id} className="choice">
                <input type="radio" name="font" checked={font === ft.id} onChange={() => pickFont(ft.id)} />
                <span
                  className="font-sample"
                  style={{
                    fontFamily: ft.vars['--inv-names-font'],
                    fontWeight: Number(ft.vars['--inv-names-weight']),
                    textTransform: ft.vars['--inv-names-transform'] === 'uppercase' ? 'uppercase' : 'none',
                    fontSize: ft.vars['--inv-names-transform'] === 'uppercase' ? 16 : 22,
                  }}
                  aria-hidden
                >
                  {wedding.name}
                </span>
                <span className="choice-row">
                  <strong>{ft.name}</strong>
                  {ft.id === tpl.font ? (
                    <small>De la plantilla</small>
                  ) : (
                    ft.premium && locked(`font:${ft.id}`) && <PremiumBadge />
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Portada</legend>
          <div className="choice-grid" role="radiogroup" aria-label="Forma de la portada">
            {covers.map((c) => (
              <label key={c.id} className="choice">
                <input type="radio" name="cover" checked={coverLayout === c.id} onChange={() => pickCover(c.id)} />
                <span className={`cover-mini ${c.id}`} aria-hidden>
                  <span />
                  <i />
                </span>
                <strong>{c.name}</strong>
                {c.id === tpl.cover ? (
                  <small>De la plantilla</small>
                ) : (
                  c.premium && c.id === 'full' && locked('cover:full') && <PremiumBadge />
                )}
              </label>
            ))}
          </div>
          {coverLayout === 'none' ? (
            <p className="field-hint">Esta portada no lleva foto: los nombres van solos arriba.</p>
          ) : (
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
                      aria-label="Quitar foto"
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickCoverPhoto} />
        </fieldset>

        <fieldset>
          <legend>Adornos</legend>
          <p className="field-hint">Monograma con sus iniciales ({initials(wedding.name)}) o el suyo propio</p>
          <div className="chip-row" role="radiogroup" aria-label="Monograma">
            {monograms.map((m) => (
              <label key={m.id} className="choice">
                <input
                  type="radio"
                  name="monogram"
                  checked={f.design.monogram === m.id}
                  onChange={() => setDesign({ monogram: m.id })}
                />
                <strong>{m.name}</strong>
                {m.premium && locked(`monogram:${m.id}`) && <PremiumBadge />}
              </label>
            ))}
          </div>
          {f.design.monogram === 'custom' && (
            <div className="monogram-upload">
              {f.design.monogramImage ? (
                <img
                  src={coverUrl(f.design.monogramImage) ?? undefined}
                  alt="Su monograma"
                  className="monogram-thumb"
                />
              ) : (
                <div className="monogram-thumb cover-thumb-empty" aria-hidden>
                  <ImagePlus size={24} />
                </div>
              )}
              <p className="field-hint">
                PNG o SVG con fondo transparente, cuadrado y de al menos 600 × 600 px. Lo dejamos en 800 × 800 para que
                se vea nítido en cualquier celular.
              </p>
              <button
                type="button"
                className="secondary btn-icon"
                onClick={() => monogramRef.current?.click()}
                disabled={uploadingMonogram}
              >
                <ImagePlus size={16} />{' '}
                {uploadingMonogram ? 'Subiendo...' : f.design.monogramImage ? 'Cambiar monograma' : 'Subir monograma'}
              </button>
              <input ref={monogramRef} type="file" accept={MONOGRAM_TYPES.join(',')} hidden onChange={pickMonogram} />
            </div>
          )}
          <div className="check-row">
            <input
              id="inv-countdown"
              type="checkbox"
              checked={f.design.countdown}
              onChange={(e) => setDesign({ countdown: e.target.checked })}
            />
            <div>
              <label htmlFor="inv-countdown">Cuenta regresiva ("Faltan 120 días")</label>
            </div>
          </div>
          <div className="check-row">
            <input
              id="inv-icons"
              type="checkbox"
              checked={f.design.icons}
              onChange={(e) => setDesign({ icons: e.target.checked })}
            />
            <div>
              <label htmlFor="inv-icons">Iconitos en los títulos (Ceremonia, Recepción...)</label>
            </div>
          </div>
          <p className="field-hint">Separador entre secciones</p>
          <div className="choice-grid ornament-grid" role="radiogroup" aria-label="Separador entre secciones">
            {dividers.map((dv) => (
              <label key={dv.id} className="choice">
                <input
                  type="radio"
                  name="divider"
                  checked={f.design.divider === dv.id}
                  onChange={() => setDesign({ divider: dv.id })}
                />
                <span
                  className={
                    dv.id === 'template'
                      ? `orn-preview tpl-${f.template}${lineOnlyTemplates.includes(f.template) ? ' as-line' : ''}`
                      : dv.id === 'line'
                        ? 'orn-preview as-line'
                        : dv.id === 'none'
                          ? 'orn-preview as-none'
                          : 'orn-preview'
                  }
                  style={
                    {
                      '--sample-color': f.design.color ?? tpl.palettes[f.design.palette]?.accent,
                      ...(isOrnament(dv.id) ? ornamentVars(dv.id) : {}),
                    } as CSSProperties
                  }
                  aria-hidden
                />
                <strong>{dv.name}</strong>
                {dv.premium && locked(`divider:${dv.id}`) && <PremiumBadge />}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Al abrir</legend>
          <div className="check-row">
            <input
              id="inv-envelope"
              type="checkbox"
              checked={f.design.envelope}
              onChange={(e) => setDesign({ envelope: e.target.checked })}
              aria-describedby="inv-envelope-hint"
            />
            <div>
              <label htmlFor="inv-envelope">Sobre animado {locked('envelope') && <PremiumBadge />}</label>
              <small id="inv-envelope-hint">
                Cada familia ve un sobre con su nombre y su sello, y lo abre con un toque.
              </small>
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
            {counter('message')}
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
                maxLength={ITEM_LABEL_MAX}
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
            <label>
              Hashtag (opcional)
              <input {...field('hashtag')} placeholder="#AnaYLuis2027" />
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
            {counter('gifts_note')}
          </label>
          {f.gifts.map((g, i) => (
            <div key={i} className="pair-row gift-row">
              <input
                value={g.label}
                onChange={(e) => set({ gifts: f.gifts.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
                placeholder="Liverpool"
                maxLength={GIFT_LABEL_MAX}
                aria-label={`Tienda ${i + 1}`}
                required
              />
              <input
                type="url"
                value={g.url}
                onChange={(e) => set({ gifts: f.gifts.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
                placeholder="https://... (link a su mesa)"
                maxLength={URL_MAX}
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

        <fieldset>
          <legend>Galería (opcional) {locked('gallery') && <PremiumBadge />}</legend>
          <p className="field-hint">
            Hasta {MAX_GALLERY} fotos de su sesión o de ustedes. Se reducen solas para que carguen rápido.
          </p>
          {f.gallery.length > 0 && (
            <div className="gallery-editor">
              {f.gallery.map((path, i) => (
                <figure key={path}>
                  <img src={coverUrl(path) ?? undefined} alt={`Foto ${i + 1} de la galería`} />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Quitar foto ${i + 1}`}
                    onClick={() => set({ gallery: f.gallery.filter((p) => p !== path) })}
                  >
                    <X size={16} />
                  </button>
                </figure>
              ))}
            </div>
          )}
          {f.gallery.length < MAX_GALLERY && (
            <button
              type="button"
              className="secondary btn-icon"
              onClick={() => galleryRef.current?.click()}
              disabled={uploadingGallery}
            >
              <ImagePlus size={16} /> {uploadingGallery ? 'Subiendo...' : 'Agregar fotos'}
            </button>
          )}
          <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={pickGallery} />
        </fieldset>

        <fieldset>
          <legend>Orden de las secciones</legend>
          <p className="field-hint">Las que no tienen datos no aparecen en la invitación.</p>
          <ol className="section-order">
            {f.design.order.map((id, i) => (
              <li key={id}>
                <span>
                  {sectionNames[id]} {!hasContent[id] && <small>· sin datos</small>}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => move(id, -1)}
                  disabled={i === 0}
                  aria-label={`Subir ${sectionNames[id]}`}
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => move(id, 1)}
                  disabled={i === f.design.order.length - 1}
                  aria-label={`Bajar ${sectionNames[id]}`}
                >
                  <ArrowDown size={18} />
                </button>
              </li>
            ))}
          </ol>
        </fieldset>

        <PremiumDialog
          open={showPremium}
          weddingId={wedding.id}
          returnPath={`/weddings/${wedding.id}/invitados/invitacion`}
          onClose={closePremium}
        />

        <div className="editor-foot">
          {needsPremium && (
            <div className="premium-note">
              <p>
                Usan Premium: {pending.map(featureLabel).join(', ')}. Pruébenlo aquí; para guardarlo, desbloquéenlo con
                un pago único de {premiumPriceLabel}.
              </p>
              <button type="button" className="secondary" onClick={dropPremium}>
                Quitar lo Premium
              </button>
              <button type="button" className="btn-icon" onClick={openPremium}>
                <Sparkles size={16} /> Desbloquear
              </button>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <button type="submit" disabled={saving || uploading || uploadingGallery || uploadingMonogram}>
            {saving ? 'Guardando...' : 'Guardar invitación'}
          </button>
        </div>
      </form>

      <aside className="invitation-live" aria-label="Vista previa">
        <p className="invitation-live-label">Vista previa</p>
        <div className="invitation-frame">{preview}</div>
        <p className="invitation-live-note">Así la verá cada familia en su celular.</p>
      </aside>
    </div>
  )
}
