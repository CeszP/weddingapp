import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Camera, CircleCheck, ImagePlus, Images } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatLongDate } from '../lib/dates'
import { loadGuest, removeMyPhoto, saveGuest, uploadDayPhoto } from '../lib/day'
import type { DayInfo, DayPhoto, Guest } from '../lib/day'
import PhotoGallery from '../components/PhotoGallery'
import SpyMission from '../components/SpyMission'

type Filter = 'all' | 'mine' | 'missions'

// /dia/:token — lo que abre el QR en las mesas: el invitado escribe su nombre (sin cuenta), sube fotos
// y ve la galería de todos. Se actualiza sola cada rato para ver lo que van subiendo los demás.
export default function DayPage() {
  const { token = '' } = useParams()
  const [info, setInfo] = useState<DayInfo | null | undefined>(undefined)
  const [guest, setGuest] = useState<Guest | null>(() => loadGuest(token))
  const [photos, setPhotos] = useState<DayPhoto[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  // Sube cada vez que se recarga la galería, para que el juego de espías también se actualice
  const [tick, setTick] = useState(0)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const validToken = /^[0-9a-f-]{36}$/i.test(token)

  const loadPhotos = useCallback(async () => {
    if (!validToken) return
    const { data } = await supabase.rpc('day_photos', {
      p_token: token,
      p_guest_key: guest?.key ?? crypto.randomUUID(),
    })
    if (data) setPhotos(data as DayPhoto[])
    setTick((t) => t + 1)
  }, [token, guest?.key, validToken])

  useEffect(() => {
    if (!validToken) {
      setInfo(null)
      return
    }
    supabase.rpc('day_info', { p_token: token }).then(({ data }) => setInfo((data as DayInfo | null) ?? null))
  }, [token, validToken])

  useEffect(() => {
    if (!info || !guest) return
    loadPhotos()
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') loadPhotos()
    }, 20000)
    return () => clearInterval(t)
  }, [info, guest, loadPhotos])

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!guest || files.length === 0) return
    setNotice(null)
    let failed: string | null = null
    let ok = 0
    for (let i = 0; i < files.length; i++) {
      setProgress({ done: i, total: files.length })
      const err = await uploadDayPhoto(token, files[i], guest)
      if (err) failed = err
      else ok++
      // Se van viendo conforme suben
      if (!err && (i === files.length - 1 || i % 3 === 2)) await loadPhotos()
    }
    setProgress(null)
    await loadPhotos()
    if (failed && ok === 0) setNotice({ ok: false, text: failed })
    else if (failed) setNotice({ ok: false, text: `Subimos ${ok} de ${files.length}. ${failed}` })
    else
      setNotice({
        ok: true,
        text: ok === 1 ? '¡Listo! Tu foto ya está en la galería.' : `¡Listo! Subiste ${ok} fotos.`,
      })
  }

  if (info === undefined) return <div className="day-page day-loading" aria-busy="true" />

  if (info === null)
    return (
      <div className="day-page">
        <main className="day-main day-center">
          <h1 className="day-title">Este enlace ya no funciona</h1>
          <p className="day-sub">Pide a los novios el código QR más reciente.</p>
        </main>
      </div>
    )

  if (!guest)
    return (
      <div className="day-page">
        <main className="day-main day-center">
          <NameForm info={info} onSave={(name) => setGuest(saveGuest(token, name))} />
        </main>
      </div>
    )

  const mine = photos.filter((p) => p.mine)
  const missions = photos.filter((p) => p.mission)
  const shown = filter === 'mine' ? mine : filter === 'missions' ? missions : photos
  const uploading = progress !== null

  return (
    <div className="day-page">
      <header className="day-head">
        <p className="day-eyebrow">{info.event_date ? formatLongDate(info.event_date) : 'Nuestra boda'}</p>
        <h1 className="day-title">{info.name}</h1>
        <p className="day-sub">
          Hola, {guest.name}.{' '}
          <button
            type="button"
            className="link"
            onClick={async () => {
              const name = window.prompt('¿Cómo te llamas?', guest.name)?.trim()
              if (!name || name === guest.name) return
              // Sus fotos ya subidas (y su lugar en el ranking) también llevan el nombre nuevo.
              // Al cambiar el invitado se recargan la galería y el juego.
              await supabase.rpc('rename_day_guest', { p_token: token, p_guest_key: guest.key, p_name: name })
              setGuest(saveGuest(token, name, guest.key))
            }}
          >
            Cambiar nombre
          </button>
        </p>
      </header>

      <main className="day-main">
        {info.spy && <SpyMission token={token} guest={guest} refreshKey={tick} onUploaded={loadPhotos} />}

        {info.open ? (
          <section className="day-upload">
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={upload} />
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={upload} />
            <button
              type="button"
              className="day-upload-main"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              <ImagePlus size={22} aria-hidden />
              {uploading ? `Subiendo ${progress.done + 1} de ${progress.total}...` : 'Subir fotos'}
            </button>
            <button
              type="button"
              className="secondary day-upload-camera"
              onClick={() => cameraRef.current?.click()}
              disabled={uploading}
            >
              <Camera size={20} aria-hidden /> Tomar foto
            </button>
            {uploading && (
              <div
                className="day-progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
              >
                <span style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
            )}
            {notice && (
              <p className={notice.ok ? 'day-notice ok' : 'day-notice error'} role="status">
                {notice.ok && <CircleCheck size={16} aria-hidden />} {notice.text}
              </p>
            )}
          </section>
        ) : (
          <p className="day-closed">La subida de fotos está cerrada. Aquí siguen todas las que compartieron.</p>
        )}

        <section className="day-gallery">
          <div className="day-gallery-head">
            <h2>
              <Images size={18} aria-hidden /> {photos.length} {photos.length === 1 ? 'foto' : 'fotos'}
            </h2>
            {(mine.length > 0 || missions.length > 0) && (
              <div className="chips">
                <button
                  type="button"
                  className={`chip ${filter === 'all' ? 'active' : ''}`}
                  onClick={() => setFilter('all')}
                >
                  Todas
                </button>
                {mine.length > 0 && (
                  <button
                    type="button"
                    className={`chip ${filter === 'mine' ? 'active' : ''}`}
                    onClick={() => setFilter('mine')}
                  >
                    Mías ({mine.length})
                  </button>
                )}
                {missions.length > 0 && (
                  <button
                    type="button"
                    className={`chip ${filter === 'missions' ? 'active' : ''}`}
                    onClick={() => setFilter('missions')}
                  >
                    Misiones ({missions.length})
                  </button>
                )}
              </div>
            )}
          </div>
          {shown.length === 0 ? (
            <p className="day-empty">{info.open ? 'Sé el primero en compartir una foto.' : 'Aún no hay fotos.'}</p>
          ) : (
            <PhotoGallery
              photos={shown}
              label={info.name}
              canRemove={(p) => !!p.mine}
              onRemove={async (p) => {
                const err = await removeMyPhoto(p, guest)
                if (!err) {
                  setPhotos((list) => list.filter((x) => x.id !== p.id))
                  if (p.mission) setTick((t) => t + 1)
                }
                return err
              }}
            />
          )}
        </section>
      </main>
      <footer className="day-foot">Hecho con Lazo</footer>
    </div>
  )
}

function NameForm({ info, onSave }: { info: DayInfo; onSave: (name: string) => void }) {
  const [name, setName] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    if (name.trim()) onSave(name)
  }
  return (
    <form onSubmit={submit} className="day-name">
      <p className="day-eyebrow">{info.event_date ? formatLongDate(info.event_date) : 'Bienvenido'}</p>
      <h1 className="day-title">{info.name}</h1>
      <p className="day-sub">
        {info.spy
          ? 'Comparte tus fotos, mira las de todos y cumple misiones secretas para ganar puntos.'
          : 'Comparte tus fotos de la boda y mira las de todos.'}
      </p>
      <label>
        ¿Cómo te llamas?
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tu nombre"
          maxLength={60}
          autoComplete="name"
          required
          autoFocus
        />
      </label>
      <button type="submit" disabled={!name.trim()}>
        Entrar
      </button>
      <p className="field-hint">Sin registrarte. Tu nombre aparece en las fotos que subas.</p>
    </form>
  )
}
