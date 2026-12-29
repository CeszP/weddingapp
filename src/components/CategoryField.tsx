import { useState } from 'react'

const NEW = '__new__'

/**
 * Categoría de un gasto o de una familia. Si ya hay categorías (o sugerencias), se elige de una lista;
 * "+ Nueva categoría…" deja escribir otra. Sin ninguna todavía, es un campo de texto.
 */
export default function CategoryField(props: {
  label?: string
  value: string
  onChange: (value: string) => void
  /** Las que ya se usan en esta boda */
  existing: string[]
  /** Sugerencias aunque nadie las haya usado (p. ej. categorías de viaje) */
  suggestions?: string[]
  placeholder?: string
  className?: string
}) {
  const { label = 'Categoría', value, onChange, existing, suggestions = [], placeholder, className } = props
  const [typing, setTyping] = useState(false)
  const clean = (list: string[]) =>
    [...new Set(list.map((c) => c.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))
  const base = clean([...existing, ...suggestions])
  // La que ya trae (p. ej. sugerida por un paquete) también sale en la lista
  const options = clean([...base, value])

  if (base.length === 0 || typing) {
    return (
      <label className={className}>
        {label}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={base.length === 0 ? (placeholder ?? 'Opcional') : 'Escribe la nueva categoría'}
          maxLength={60}
          autoFocus={typing && value === ''}
        />
        {base.length > 0 && (
          <button
            type="button"
            className="link field-hint category-back"
            onClick={() => {
              setTyping(false)
              if (!base.includes(value.trim())) onChange('')
            }}
          >
            Elegir de mis categorías
          </button>
        )}
      </label>
    )
  }

  return (
    <label className={className}>
      {label}
      <select
        value={options.includes(value) ? value : ''}
        onChange={(e) => {
          if (e.target.value === NEW) {
            setTyping(true)
            onChange('')
          } else onChange(e.target.value)
        }}
      >
        <option value="">Sin categoría</option>
        {options.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
        <option value={NEW}>+ Nueva categoría…</option>
      </select>
    </label>
  )
}
