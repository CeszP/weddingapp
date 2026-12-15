import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import Modal from './Modal'
import { supabase } from '../lib/supabase'
import { formatMoney } from '../lib/money'
import { applyPackage, fetchPackages, packageTotals } from '../lib/packages'
import type { PackageWithItems } from '../lib/packages'

// Aplicar un paquete del catálogo a una boda: sus servicios se copian y luego se ajustan aquí
export default function ApplyPackageDialog(props: {
  open: boolean
  wedding: { id: string; guest_estimate: number | null; currency: string }
  applied: string[] // paquetes que ya están en la boda (por nombre)
  onClose: () => void
  onApplied: () => void
  /** Se guardaron los invitados estimados de la boda: hay que volver a leerla */
  onEstimateSaved: () => void
}) {
  const { open, wedding, applied, onClose, onApplied, onEstimateSaved } = props
  const [packages, setPackages] = useState<PackageWithItems[] | null>(null)
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [estimate, setEstimate] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setSelected('')
    setError(null)
    setEstimate('')
    fetchPackages().then((res) => {
      if (cancelled) return
      if (res.error) setError(res.error)
      setPackages(res.packages.filter((p) => p.items.length > 0))
    })
    return () => {
      cancelled = true
    }
  }, [open])

  // Sin invitados estimados, lo que se cobra por invitado saldría en $0: se piden aquí mismo
  const missingEstimate = !wedding.guest_estimate
  const typed = Number(estimate)
  const guests = missingEstimate ? (typed > 0 ? Math.floor(typed) : 0) : (wedding.guest_estimate ?? 0)
  const pkg = packages?.find((p) => p.id === selected)
  const repeated = pkg ? applied.includes(pkg.name) : false
  const needsEstimate = missingEstimate && !!pkg?.items.some((i) => i.pricing_model === 'per_guest')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!selected) return
    setError(null)
    setBusy(true)
    if (needsEstimate && guests > 0) {
      const { error: estErr } = await supabase.from('weddings').update({ guest_estimate: guests }).eq('id', wedding.id)
      if (estErr) {
        setBusy(false)
        return setError('No pudimos guardar los invitados estimados. Intenta de nuevo.')
      }
      onEstimateSaved()
    }
    const err = await applyPackage(wedding.id, selected)
    setBusy(false)
    if (err) return setError(err)
    onApplied()
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Aplicar paquete" subtitle="Sus servicios se agregan a esta boda">
      <form onSubmit={submit} className="modal-form">
        <div className="modal-body">
          {error && <p className="error">{error}</p>}
          {packages === null && <p className="page-loading">Cargando...</p>}
          {packages?.length === 0 && (
            <p className="form-note">
              Aún no tienes paquetes con servicios. <Link to="/paquetes">Arma tu catálogo en Paquetes</Link>.
            </p>
          )}
          {packages && packages.length > 0 && (
            <div className="package-options" role="radiogroup" aria-label="Paquete">
              {packages.map((p) => {
                const t = packageTotals(p.items, guests)
                return (
                  <label key={p.id} className={`package-option ${selected === p.id ? 'on' : ''}`}>
                    <input
                      type="radio"
                      name="package"
                      value={p.id}
                      checked={selected === p.id}
                      onChange={() => setSelected(p.id)}
                    />
                    <span className="package-option-main">
                      <strong>{p.name}</strong>
                      <small>{p.items.map((i) => i.concept).join(', ')}</small>
                    </span>
                    <span className="package-option-price">
                      <strong>{formatMoney(t.price, wedding.currency)}</strong>
                      {t.perGuest && <small>con {guests} invitados</small>}
                      {t.couplePays > 0 && (
                        <small>+ {formatMoney(t.couplePays, wedding.currency)} que paga la pareja</small>
                      )}
                    </span>
                  </label>
                )
              })}
            </div>
          )}
          {needsEstimate && (
            <div>
              <label>
                Invitados estimados
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  placeholder="Ej. 150"
                  value={estimate}
                  onChange={(e) => setEstimate(e.target.value)}
                />
              </label>
              <p className={guests > 0 ? 'field-hint' : 'form-note warning-note'}>
                {guests > 0
                  ? `${pkg?.name} cobra servicios por invitado: se calculan con ${guests} y se recalculan solos si cambia el número.`
                  : `${pkg?.name} cobra servicios por invitado y esta boda aún no tiene invitados estimados. Ponlos aquí; si no, esos servicios quedan en $0.`}
              </p>
            </div>
          )}
          {repeated && (
            <p className="form-note warning-note">
              Esta boda ya tiene los servicios de {pkg?.name}. Si lo aplicas otra vez se duplican.
            </p>
          )}
          {packages && packages.length > 0 && (
            <p className="field-hint">
              Después puedes ajustar precios o quitar servicios solo para esta boda; tu catálogo no cambia.
            </p>
          )}
        </div>
        <footer className="modal-foot">
          <button type="button" className="secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" disabled={busy || !selected}>
            {busy ? 'Aplicando...' : repeated ? 'Aplicar de nuevo' : 'Aplicar paquete'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
