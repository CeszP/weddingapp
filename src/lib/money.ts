// Montos: sin centavos cuando son cerrados ($225,000), con centavos cuando los hay ($1,250.50)
export function formatMoney(amount: number | null | undefined, currency: string) {
  const value = amount ?? 0
  const whole = Math.round(value * 100) % 100 === 0
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)
}
