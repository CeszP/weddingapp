import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Pencil, Plus, Target, Trash2, Trophy } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { LEVELS, pointsLabel } from '../lib/day'
import ConfirmDialog from './ConfirmDialog'

type Mission = { id: string; text: string; points: number; active: boolean; created_at: string }
type Score = { guest_key: string; guest_name: string; points: number; missions: number }

// Juego de espías en la app de la pareja y el planner: prenderlo, el ranking y la lista de misiones
export default function SpyAdmin({
  weddingId,
  spyOpen,
  dayOpen,
  canManage,
  refreshKey,
  onChanged,
}: {
  weddingId: string
  spyOpen: boolean
  dayOpen: boolean
  canManage: boolean
  /** Cambia cuando se recargan las fotos, para traer el ranking al día */
  refreshKey: number
  onChanged: () => void
}) {
  const [missions, setMissions] = useState<Mission[]>([])
  const [done, setDone] = useState<Record<string, number>>({})
  const [ranking, setRanking] = useState<Score[]>([])
  const [pendingOpen, setPendingOpen] = useState<boolean | null>(null)
  if (pendingOpen !== null && pendingOpen === spyOpen) setPendingOpen(null)
  const open = pendingOpen ?? spyOpen
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Mission | null>(null)

  const load = useCallback(async () => {
    const [m, p, r] = await Promise.all([
      supabase
        .from('spy_missions')
        .select('id, text, points, active, created_at')
        .eq('wedding_id', weddingId)
        .order('points')
        .order('created_at'),
      supabase
        .from('wedding_photos')
        .select('mission_id')
        .eq('wedding_id', weddingId)
        .eq('removed', false)
        .not('mission_id', 'is', null),
      supabase.rpc('spy_ranking', { p_wedding: weddingId }),
    ])
    if (m.data) setMissions(m.data)
    if (p.data) {
      const counts: Record<string, number> = {}
      for (const row of p.data) counts[row.mission_id!] = (counts[row.mission_id!] ?? 0) + 1
      setDone(counts)
    }
    if (r.data) setRanking(r.data)
  }, [weddingId])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  async function toggleGame(value: boolean) {
    setError(null)
    setBusy(true)
    setPendingOpen(value)
    const { error } = await supabase.rpc('set_spy_open', { p_wedding: weddingId, p_open: value })
    setBusy(false)
    if (error) {
      setPendingOpen(null)
      return setError('No pudimos guardar el cambio. Intenta de nuevo.')
    }
    await load()
    onChanged()
  }

  async function save(id: string | null, text: string, points: number) {
    setError(null)
    const { error } = id
      ? await supabase.from('spy_missions').update({ text: text.trim(), points }).eq('id', id)
      : await supabase.from('spy_missions').insert({ wedding_id: weddingId, text: text.trim(), points })
    if (error) {
      setError('No pudimos guardar la misión.')
      return false
    }
    setEditing(null)
    await load()
    return true
  }

  async function setActive(m: Mission, active: boolean) {
    setMissions((list) => list.map((x) => (x.id === m.id ? { ...x, active } : x)))
    const { error } = await supabase.from('spy_missions').update({ active }).eq('id', m.id)
    if (error) {
      setError('No pudimos guardar el cambio.')
      load()
    }
  }

  async function remove() {
    if (!deleting) return
    setBusy(true)
    const { error } = await supabase.from('spy_missions').delete().eq('id', deleting.id)
    setBusy(false)
    if (error) return setError('No pudimos borrar la misión.')
    setDeleting(null)
    await load()
    onChanged()
  }

  const activeCount = missions.filter((m) => m.active).length

  return (
    <section className="card spy-admin">
      <h3>
        <Target size={20} aria-hidden /> Juego de espías
      </h3>
      <p className="card-caption">
        Al entrar con el QR, cada invitado recibe una misión secreta al azar. La cumple subiendo una foto de prueba y
        gana puntos (fácil 1, media 2, difícil 3). Si una foto es trampa, quítenla de la galería y sus puntos se restan.
      </p>
      {error && <p className="error">{error}</p>}

      {canManage && (
        <div className="check-row">
          <input
            id="spy-open"
            type="checkbox"
            checked={open}
            disabled={busy}
            onChange={(e) => toggleGame(e.target.checked)}
          />
          <div>
            <label htmlFor="spy-open">Activar el juego de espías</label>
            <small className={open && !dayOpen ? 'warning-text' : undefined}>
              {!open
                ? 'Apagado: los invitados solo ven las fotos.'
                : dayOpen
                  ? `Activo: ${activeCount} ${activeCount === 1 ? 'misión' : 'misiones'} en juego.`
                  : 'Activa también "Recibir fotos de los invitados" para que puedan jugar.'}
            </small>
          </div>
        </div>
      )}

      {ranking.length > 0 && (
        <div className="spy-admin-ranking">
          <h4>
            <Trophy size={16} aria-hidden /> Ranking de agentes
          </h4>
          <ol>
            {ranking.slice(0, 10).map((s) => (
              <li key={s.guest_key}>
                <span>{s.guest_name}</span>
                <small>
                  {s.missions} {s.missions === 1 ? 'misión' : 'misiones'}
                </small>
                <strong>{pointsLabel(s.points)}</strong>
              </li>
            ))}
          </ol>
        </div>
      )}

      {missions.length > 0 && (
        <details className="spy-missions">
          <summary>
            Misiones ({activeCount} en juego
            {missions.length > activeCount ? `, ${missions.length - activeCount} fuera` : ''})
          </summary>
          <ul>
            {missions.map((m) =>
              editing === m.id ? (
                <li key={m.id}>
                  <MissionForm
                    initial={m}
                    onSave={(text, points) => save(m.id, text, points)}
                    onCancel={() => setEditing(null)}
                  />
                </li>
              ) : (
                <li key={m.id} className={m.active ? undefined : 'off'}>
                  {canManage && (
                    <input
                      type="checkbox"
                      checked={m.active}
                      onChange={(e) => setActive(m, e.target.checked)}
                      aria-label={m.active ? 'Quitar del juego' : 'Poner en juego'}
                      title={m.active ? 'En juego' : 'Fuera del juego'}
                    />
                  )}
                  <div className="spy-mission-text">
                    <span>{m.text}</span>
                    <small>
                      <span className={`spy-level-chip l${m.points}`}>{LEVELS[m.points]}</span>
                      {done[m.id] ? ` Cumplida ${done[m.id]} ${done[m.id] === 1 ? 'vez' : 'veces'}` : ''}
                    </small>
                  </div>
                  {canManage && (
                    <span className="spy-mission-actions">
                      <button type="button" className="icon-btn" onClick={() => setEditing(m.id)} aria-label="Editar">
                        <Pencil size={16} />
                      </button>
                      <button type="button" className="icon-btn" onClick={() => setDeleting(m)} aria-label="Borrar">
                        <Trash2 size={16} />
                      </button>
                    </span>
                  )}
                </li>
              ),
            )}
          </ul>
          {canManage &&
            (editing === 'new' ? (
              <MissionForm onSave={(text, points) => save(null, text, points)} onCancel={() => setEditing(null)} />
            ) : (
              <button type="button" className="secondary btn-icon" onClick={() => setEditing('new')}>
                <Plus size={16} /> Agregar misión
              </button>
            ))}
        </details>
      )}

      <ConfirmDialog
        open={!!deleting}
        title="¿Borrar esta misión?"
        confirmLabel="Borrar"
        danger
        busy={busy}
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      >
        <p>“{deleting?.text}”</p>
        {deleting && done[deleting.id] ? (
          <p>
            Ya la cumplieron {done[deleting.id]} {done[deleting.id] === 1 ? 'vez' : 'veces'}: esas fotos se quedan en la
            galería, pero sus puntos se restan. Si solo quieren que ya no le toque a nadie, desmárquenla.
          </p>
        ) : (
          <p>Si solo quieren que ya no le toque a nadie, también pueden desmarcarla.</p>
        )}
      </ConfirmDialog>
    </section>
  )
}

function MissionForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Mission
  onSave: (text: string, points: number) => Promise<boolean>
  onCancel: () => void
}) {
  const [text, setText] = useState(initial?.text ?? '')
  const [points, setPoints] = useState(initial?.points ?? 1)
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (text.trim().length < 3) return
    setSaving(true)
    await onSave(text, points)
    setSaving(false)
  }

  return (
    <form className="spy-mission-form" onSubmit={submit}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ej. Foto con alguien que tenga lentes"
        maxLength={200}
        aria-label="Misión"
        autoFocus
        required
      />
      <select value={points} onChange={(e) => setPoints(Number(e.target.value))} aria-label="Dificultad">
        {[1, 2, 3].map((p) => (
          <option key={p} value={p}>
            {LEVELS[p]} ({pointsLabel(p)})
          </option>
        ))}
      </select>
      <button type="submit" disabled={saving || text.trim().length < 3}>
        {saving ? 'Guardando...' : 'Guardar'}
      </button>
      <button type="button" className="secondary" onClick={onCancel} disabled={saving}>
        Cancelar
      </button>
    </form>
  )
}
