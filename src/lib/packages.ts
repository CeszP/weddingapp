// Paquetes del planner: su catálogo de servicios para aplicar a una boda
import { supabase } from './supabase'
import type { Database } from './database.types'

export type Package = Database['public']['Tables']['planner_packages']['Row']
export type PackageItem = Database['public']['Tables']['planner_package_items']['Row']
export type PackageDish = Database['public']['Tables']['planner_package_dishes']['Row']
export type PackageWithItems = Package & { items: PackageItem[]; dishes: PackageDish[] }

export async function fetchPackages(): Promise<{ packages: PackageWithItems[]; error: string | null }> {
  const { data, error } = await supabase
    .from('planner_packages')
    .select('*, items:planner_package_items(*), dishes:planner_package_dishes(*)')
    .order('position')
    .order('created_at')
  if (error) return { packages: [], error: error.message }
  return {
    packages: (data ?? []).map((p) => ({
      ...p,
      items: [...p.items].sort((a, b) => a.position - b.position || a.concept.localeCompare(b.concept)),
      dishes: [...(p.dishes ?? [])].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
    })),
    error: null,
  }
}

/** Invitados con los que se cobra: nunca menos que el mínimo del paquete o del servicio */
export const chargedGuests = (guests: number | null | undefined, min: number | null | undefined) =>
  Math.max(guests ?? 0, min ?? 0)

/** Precio y costo de un servicio para cierto número de invitados (y el mínimo del paquete) */
export function itemAmounts(
  item: Pick<PackageItem, 'pricing_model' | 'amount' | 'internal_cost'>,
  guests: number,
  minGuests: number | null = null,
) {
  const k = item.pricing_model === 'per_guest' ? chargedGuests(guests, minGuests) : 1
  return { price: item.amount * k, cost: item.internal_cost == null ? null : item.internal_cost * k }
}

/**
 * Total del paquete; el costo solo cuenta si todos sus servicios lo tienen (si no, el margen engañaría).
 * Lo que paga la pareja directo no es cobro del planner: va aparte (couplePays).
 */
export function packageTotals(items: PackageItem[], guests: number, minGuests: number | null = null) {
  let price = 0
  let cost = 0
  let couplePays = 0
  let missingCost = false
  const charged = items.filter((i) => !i.couple_pays)
  for (const i of items) {
    const a = itemAmounts(i, guests, minGuests)
    if (i.couple_pays) {
      couplePays += a.price
      continue
    }
    price += a.price
    if (a.cost == null) missingCost = true
    else cost += a.cost
  }
  const perGuest = items.some((i) => i.pricing_model === 'per_guest')
  return { price, cost: charged.length > 0 && !missingCost ? cost : null, perGuest, couplePays }
}

/**
 * Aplica el paquete a la boda. replace: conceptos repetidos que se cambian por los del paquete
 * (los demás repetidos se dejan como están).
 */
export async function applyPackage(weddingId: string, packageId: string, replace: string[] = []): Promise<string | null> {
  const { error } = await supabase.rpc('apply_package', { p_wedding: weddingId, p_package: packageId, p_replace: replace })
  if (!error) return null
  if (error.message.includes('not_allowed')) return 'Solo quien organiza la boda puede aplicar sus paquetes.'
  return error.message
}

/** Para comparar conceptos o nombres: sin mayúsculas, acentos ni espacios de más */
export const conceptKey = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
