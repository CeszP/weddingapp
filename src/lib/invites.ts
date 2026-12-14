// Invitación pendiente: quien abre el link sin sesión primero entra o se registra.
// Guardamos el token para regresarla al link al terminar (también tras confirmar el correo).
const KEY = 'lazo.pendingInvite'

export function savePendingInvite(token: string) {
  localStorage.setItem(KEY, token)
}

export function clearPendingInvite() {
  localStorage.removeItem(KEY)
}

/** Ruta de la invitación pendiente, o null si no hay */
export function pendingInvitePath() {
  const token = localStorage.getItem(KEY)
  return token ? `/invitacion/${token}` : null
}

export function inviteUrl(token: string) {
  return `${window.location.origin}/invitacion/${token}`
}

// Errores del servidor (accept_wedding_invite) en palabras para la persona invitada
export function inviteErrorMessage(message: string) {
  if (message.includes('invite_used')) return 'Este link ya se usó. Pide uno nuevo a quien te invitó.'
  if (message.includes('invite_expired')) return 'Este link venció. Pide uno nuevo a quien te invitó.'
  if (message.includes('invite_not_found')) return 'Este link no es válido. Pide uno nuevo a quien te invitó.'
  if (message.includes('planner_invite_not_allowed')) return 'Esta boda ya tiene wedding planner.'
  if (message.includes('planner_profile_required')) return 'Escribe el nombre de tu negocio para continuar.'
  if (message.includes('subscription_required'))
    return 'Tu plan gratis ya incluye una boda de cliente. Suscríbete desde Mis bodas para organizar esta también.'
  return 'No pudimos unirte a la boda. Intenta de nuevo.'
}
