import { useState } from 'react'
import { Navigate, useOutletContext } from 'react-router-dom'
import { Inbox, Plus } from 'lucide-react'
import { RequestCard, RequestDialog } from '../components/Requests'
import type { WeddingContext } from './WeddingLayout'

// /solicitudes — lo que la pareja pide a su planner: pendientes arriba, historial abajo
export default function Requests() {
  const { wedding, access, requests, reloadRequests } = useOutletContext<WeddingContext>()
  const [asking, setAsking] = useState(false)

  // Solo existe en bodas con planner
  if (!wedding.planner_id) return <Navigate to={`/weddings/${wedding.id}`} replace />

  const pending = requests.filter((r) => r.status === 'pending')
  const history = requests.filter((r) => r.status !== 'pending')
  const planner = access.role === 'planner'

  return (
    <div className="requests-page">
      <div className="page-head">
        <p className="page-summary">
          {planner
            ? 'Lo que la pareja pide cambiar en tus servicios. Al aprobar, el cambio se aplica solo.'
            : `Lo que maneja ${access.plannerName ?? 'su planner'} se cambia por aquí: ustedes piden y su planner aprueba.`}
        </p>
        {!planner && (
          <button type="button" className="btn-icon" onClick={() => setAsking(true)}>
            <Plus size={18} /> Pedir un servicio
          </button>
        )}
      </div>

      <section className="requests-section">
        <h3>{planner ? 'Por revisar' : 'Esperando respuesta'}</h3>
        {pending.length === 0 ? (
          <div className="card empty-state">
            <div className="icon-bubble icon-gold">
              <Inbox size={22} />
            </div>
            <h3>{planner ? 'Nada por revisar' : 'Sin solicitudes pendientes'}</h3>
            <p className="card-caption">
              {planner
                ? 'Cuando la pareja pida un cambio o un servicio nuevo, aparecerá aquí.'
                : 'Para cambiar un servicio, ábrelo en Gastos y toca "Solicitar cambio".'}
            </p>
          </div>
        ) : (
          <div className="request-list">
            {pending.map((r) => (
              <RequestCard
                key={r.id}
                request={r}
                access={access}
                currency={wedding.currency}
                onChanged={reloadRequests}
              />
            ))}
          </div>
        )}
      </section>

      {history.length > 0 && (
        <section className="requests-section">
          <h3>Historial</h3>
          <div className="request-list">
            {history.map((r) => (
              <RequestCard
                key={r.id}
                request={r}
                access={access}
                currency={wedding.currency}
                onChanged={reloadRequests}
              />
            ))}
          </div>
        </section>
      )}

      <RequestDialog
        open={asking}
        onClose={() => setAsking(false)}
        item={null}
        weddingId={wedding.id}
        plannerName={access.plannerName}
        onSent={reloadRequests}
      />
    </div>
  )
}
