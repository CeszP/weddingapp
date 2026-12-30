import { Heart } from 'lucide-react'

// Al final de la confirmación: pedir con cariño que no reenvíen su link
export default function PrivateNote({ groupName }: { groupName: string }) {
  return (
    <p className="rsvp-private">
      <Heart size={15} aria-hidden />
      <span>
        Esta invitación es solo para <strong>{groupName}</strong>. Les pedimos no reenviar este link: si alguien más
        responde desde aquí, su confirmación podría cambiar y sus lugares podrían no quedar apartados.
      </span>
    </p>
  )
}
