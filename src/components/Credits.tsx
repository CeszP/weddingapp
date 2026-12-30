import { useEffect, useState } from 'react'
import { Paperclip, Wallet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { abonoAttachment, openDocument } from '../lib/documents'
import AllocateDialog, { allocateError } from './AllocateDialog'
import type { Database } from '../lib/database.types'

type Credit = Database['public']['Tables']['wedding_credits']['Row']

// Fondo sin asignar: abonos de la pareja que el planner aún no destina a un servicio. Ambos lo ven;
// el planner lo aplica cuando quiera.
export default function CreditsNote(props: {
  weddingId: string
  currency: string
  canApply: boolean
  plannerName: string | null
  live: number
  onApplied: () => void
}) {
  const { weddingId, currency, canApply, live, onApplied } = props
  const money = (n: number) => formatMoney(n, currency)
  const [credits, setCredits] = useState<Credit[]>([])
  const [applying, setApplying] = useState<Credit | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    supabase
      .from('wedding_credits')
      .select('*')
      .eq('wedding_id', weddingId)
      .gt('remaining', 0)
      .order('paid_on')
      .then(({ data }) => {
        if (!cancelled) setCredits(data ?? [])
      })
    return () => {
      cancelled = true
    }
  }, [weddingId, live, reload])

  if (credits.length === 0) return null
  const total = credits.reduce((s, c) => s + Number(c.remaining), 0)

  return (
    <section className="credits-note">
      <header>
        <Wallet size={16} aria-hidden />
        <strong>Fondo sin asignar: {money(total)}</strong>
        {!canApply && <small>{props.plannerName ?? 'Su planner'} lo destina al servicio que se necesite.</small>}
      </header>
      <ul>
        {credits.map((c) => {
          const receipt = abonoAttachment(c)
          return (
            <li key={c.id}>
              <span>
                {money(Number(c.remaining))}
                <small>
                  abono del {formatDate(c.paid_on)}
                  {Number(c.remaining) < Number(c.amount) ? ` · de ${money(Number(c.amount))}` : ''}
                  {c.method ? ` · ${c.method}` : ''}
                </small>
              </span>
              {receipt && (
                <button
                  type="button"
                  className="icon-btn"
                  title="Ver comprobante"
                  onClick={() => openDocument(receipt)}
                >
                  <Paperclip size={16} />
                </button>
              )}
              {canApply && (
                <button type="button" className="secondary" onClick={() => setApplying(c)}>
                  Asignar
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <AllocateDialog
        open={applying !== null}
        weddingId={weddingId}
        currency={currency}
        amount={Number(applying?.remaining ?? 0)}
        title="Asignar del fondo"
        allowCredit={false}
        itemIds={null}
        confirmLabel="Asignar"
        onConfirm={async (mode, allocation) => {
          if (!applying) return null
          const { error } = await supabase.rpc('apply_wedding_credit', {
            p_credit: applying.id,
            p_mode: mode,
            p_allocation: allocation ?? undefined,
          })
          if (error) return allocateError(error.message)
          setReload((k) => k + 1)
          onApplied()
          return null
        }}
        onClose={() => setApplying(null)}
      />
    </section>
  )
}
