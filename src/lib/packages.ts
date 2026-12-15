// Paquetes del planner: su catálogo de servicios para aplicar a una boda
import { supabase } from './supabase'
import type { Database } from './database.types'

export type Package = Database['public']['Tables']['planner_packages']['Row']
export type PackageItem = Database['public']['Tables']['planner_package_items']['Row']
export type PackageWithItems = Package & { items: PackageItem[] }

export async function fetchPackages(): Promise<{ packages: PackageWithItems[]; error: string | null }> {
  const { data, error } = await supabase
    .from('planner_packages')
    .select('*, items:planner_package_items(*)')
    .order('position')
    .order('created_at')
  if (error) return { packages: [], error: error.message }
  return {
    packages: (data ?? []).map((p) => ({
      ...p,
      items: [...p.items].sort((a, b) => a.position - b.position || a.concept.localeCompare(b.concept)),
    })),
    error: null,
  }
}

/** Precio y costo de un servicio para cierto número de invitados */
export function itemAmounts(item: Pick<PackageItem, 'pricing_model' | 'amount' | 'internal_cost'>, guests: number) {
  const k = item.pricing_model === 'per_guest' ? guests : 1
  return { price: item.amount * k, cost: item.internal_cost == null ? null : item.internal_cost * k }
}

/**
 * Total del paquete; el costo solo cuenta si todos sus servicios lo tienen (si no, el margen engañaría).
 * Lo que paga la pareja directo no es cobro del planner: va aparte (couplePays).
 */
export function packageTotals(items: PackageItem[], guests: number) {
  let price = 0
  let cost = 0
  let couplePays = 0
  let missingCost = false
  const charged = items.filter((i) => !i.couple_pays)
  for (const i of items) {
    const a = itemAmounts(i, guests)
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

export async function applyPackage(weddingId: string, packageId: string): Promise<string | null> {
  const { error } = await supabase.rpc('apply_package', { p_wedding: weddingId, p_package: packageId })
  if (!error) return null
  if (error.message.includes('not_allowed')) return 'Solo quien organiza la boda puede aplicar sus paquetes.'
  return error.message
}
