import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Camera, CircleCheck, ImagePlus, Shuffle, Target, Trophy } from 'lucide-react'
import { LEVELS, dayErrorMessage, loadSpyState, pointsLabel, uploadDayPhoto } from '../lib/day'
import type { Guest, SpyState } from '../lib/day'

type Active = Extract<SpyState, { enabled: true }>

// Juego de espías en la página del invitado: su misión secreta, cumplirla con una foto, sus puntos y el top 5
export default function SpyMission({
  token,
  guest,
  refreshKey,
  onUploaded,
}: {
  token: string
  guest: Guest
  /** Cambia cuando la galería se recarga, para traer también el ranking al día */
  refreshKey: number
  onUploaded: () => void
}) {
  const [state, setState] = useState<Active | null>(null)
  const [busy, setBusy] = useState<'upload' | 'skip' | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)

  const load = useCallback(
    async (skip = false) => {
      const s = await loadSpyState(token, guest, skip)
      if (s) setState(s.enabled ? s : null)
      return s
    },
    [token, guest],
  )

  useEffect(() => {
    load()
  }, [load, refreshKey])

  async function prove(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    const mission = state?.mission
    if (!file || !mission) return
    setNotice(null)
    setBusy('upload')
    const err = await uploadDayPhoto(token, file, guest, mission.id)
    await load()
    setBusy(null)
    onUploaded()
    setNotice(err ? { ok: false, text: err } : { ok: true, text: `¡Misión cumplida! +${pointsLabel(mission.points)}.` })
  }

  async function skip() {
    setNotice(null)
    setBusy('skip')
    const s = await load(true)
    setBusy(null)
    if (!s) setNotice({ ok: false, text: dayErrorMessage('') })
  }

  if (!state) return null
  const { mission } = state

  return (
    <section className="spy-card" aria-label="Juego de espías">
      <div className="spy-head">
        <span className="spy-badge">
          <Target size={16} aria-hidden /> Tu misión secreta
        </span>
        <span className="spy-score">
          {pointsLabel(state.points)}
          {state.rank && state.players > 1 ? ` · lugar ${state.rank} de ${state.players}` : ''}
        </span>
      </div>

      {mission ? (
        <>
          <p className="spy-mission">{mission.text}</p>
          <p className="spy-level">
            {LEVELS[mission.points]} · vale {pointsLabel(mission.points)}
          </p>
          {/* La prueba se toma en el momento o se elige del álbum */}
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={prove} />
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={prove} />
          {busy === 'upload' ? (
            <p className="spy-uploading" role="status">
              Subiendo tu prueba...
            </p>
          ) : (
            <div className="spy-actions" role="group" aria-label="Cumplir misión">
              <button type="button" className="spy-do" onClick={() => cameraRef.current?.click()} disabled={!!busy}>
                <Camera size={20} aria-hidden /> Tomar foto
              </button>
              <button type="button" className="spy-album" onClick={() => fileRef.current?.click()} disabled={!!busy}>
                <ImagePlus size={18} aria-hidden /> Del álbum
              </button>
            </div>
          )}
          {state.skips_left > 0 && (
            <button type="button" className="spy-skip" onClick={skip} disabled={!!busy}>
              <Shuffle size={16} aria-hidden />{' '}
              {busy === 'skip' ? 'Buscando otra misión...' : `No puedo con esta, cambiarla (${state.skips_left})`}
            </button>
          )}
          <p className="spy-hint">Que nadie se entere. La foto de prueba se suma a la galería con tu misión.</p>
        </>
      ) : (
        <p className="spy-mission">¡Cumpliste todas las misiones! Eres el mejor agente de la boda.</p>
      )}

      {notice && (
        <p className={notice.ok ? 'spy-notice ok' : 'spy-notice error'} role="status">
          {notice.ok && <CircleCheck size={16} aria-hidden />} {notice.text}
        </p>
      )}

      {state.top.length > 0 && (
        <div className="spy-ranking">
          <h3>
            <Trophy size={16} aria-hidden /> Mejores agentes
          </h3>
          <ol>
            {state.top.map((t, i) => (
              <li key={i} className={t.me ? 'me' : undefined}>
                <span>{t.me ? `${t.name} (tú)` : t.name}</span>
                <strong>{t.points}</strong>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}
