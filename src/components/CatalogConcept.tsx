import { useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Package } from 'lucide-react'
import type { PackageWithItems } from '../lib/packages'

// Un servicio del catálogo del planner, sin repetir: si está igual en varios paquetes se junta
export type CatalogEntry = {
  key: string
  concept: string
  category: string | null
  pricing_model: 'fixed' | 'per_guest'
  amount: number
  internal_cost: number | null
  settle_days_before_event: number | null
  /** Lo paga la pareja directo: se crea como gasto de ella */
  couple_pays: boolean
  packages: string[]
}

export function buildCatalog(packages: PackageWithItems[]): CatalogEntry[] {
  const byKey = new Map<string, CatalogEntry>()
  for (const p of packages) {
    for (const i of p.items) {
      const pricing = i.pricing_model === 'per_guest' ? 'per_guest' : 'fixed'
      const key = [
        normalize(i.concept),
        pricing,
        i.amount,
        i.internal_cost ?? '',
        i.category ?? '',
        i.couple_pays,
      ].join('|')
      const found = byKey.get(key)
      if (found) {
        if (!found.packages.includes(p.name)) found.packages.push(p.name)
        continue
      }
      byKey.set(key, {
        key,
        concept: i.concept,
        category: i.category,
        pricing_model: pricing,
        amount: Number(i.amount),
        internal_cost: i.internal_cost == null ? null : Number(i.internal_cost),
        settle_days_before_event: i.settle_days_before_event,
        couple_pays: i.couple_pays,
        packages: [p.name],
      })
    }
  }
  return [...byKey.values()].sort((a, b) => a.concept.localeCompare(b.concept, 'es'))
}

// Sin acentos ni mayúsculas: "banqueté" encuentra "Banquete"
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

const MAX = 8

// Campo de concepto con sugerencias del catálogo. Elegir una llena el resto del formulario (onPick).
export default function CatalogConcept(props: {
  value: string
  onChange: (concept: string) => void
  onPick: (entry: CatalogEntry) => void
  catalog: CatalogEntry[]
  placeholder: string
  money: (n: number) => string
}) {
  const { value, onChange, onPick, catalog, placeholder, money } = props
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const q = normalize(value)
  const matches = catalog.filter((e) => normalize(e.concept).includes(q)).slice(0, MAX)
  // Si ya escribió exactamente uno, no hace falta sugerirlo
  const exact = matches.length === 1 && normalize(matches[0].concept) === q
  const showList = open && matches.length > 0 && !exact

  function pick(entry: CatalogEntry) {
    onPick(entry)
    setOpen(false)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!showList) {
      if (e.key === 'ArrowDown' && matches.length > 0) {
        setOpen(true)
        setActive(0)
        e.preventDefault()
      }
      return
    }
    if (e.key === 'ArrowDown') {
      setActive((a) => (a + 1) % matches.length)
      e.preventDefault()
    } else if (e.key === 'ArrowUp') {
      setActive((a) => (a - 1 + matches.length) % matches.length)
      e.preventDefault()
    } else if (e.key === 'Enter') {
      pick(matches[Math.min(active, matches.length - 1)])
      e.preventDefault()
    } else if (e.key === 'Escape') {
      // Cierra las sugerencias, no el modal
      setOpen(false)
      e.preventDefault()
      e.stopPropagation()
    }
  }

  return (
    <div className="combo">
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        // Al abrir el formulario el foco cae aquí: la lista sale al escribir, con clic o con ↓
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        required
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-activedescendant={showList ? `${id}-${Math.min(active, matches.length - 1)}` : undefined}
      />
      {showList && (
        <ul className="combo-list" id={`${id}-list`} role="listbox" aria-label="Servicios de tus paquetes">
          {matches.map((e, i) => (
            <li
              key={e.key}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              // mousedown: elegir antes de que el campo pierda el foco y se cierre la lista
              onMouseDown={(ev) => {
                ev.preventDefault()
                pick(e)
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="combo-main">
                <strong>{e.concept}</strong>
                <small>
                  <Package size={12} aria-hidden /> {e.packages.join(', ')}
                  {e.couple_pays && ' · lo paga la pareja'}
                </small>
              </span>
              <span className="combo-price">
                {money(e.amount)}
                {e.pricing_model === 'per_guest' && <small> por invitado</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
