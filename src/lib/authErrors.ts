// Supabase responde en inglés; traducimos los errores comunes
export function translateAuthError(message: string) {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.'
  if (m.includes('email not confirmed'))
    return 'Aún no confirmas tu correo. Busca el mensaje que te enviamos (revisa también spam).'
  if (m.includes('user already registered')) return 'Ese correo ya tiene cuenta. Inicia sesión.'
  if (m.includes('rate limit') || m.includes('security purposes'))
    return 'Demasiados intentos. Espera un momento y vuelve a intentarlo.'
  if (m.includes('should be different')) return 'La nueva contraseña debe ser distinta a la anterior.'
  if (m.includes('password should be')) return 'La contraseña debe tener al menos 6 caracteres.'
  if (m.includes('session missing') || m.includes('not authenticated'))
    return 'El enlace ya no es válido. Pide uno nuevo.'
  return message
}
