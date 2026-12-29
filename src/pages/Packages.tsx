import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Copy, Package as PackageIcon, Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/useAuth'
import { formatMoney } from '../lib/money'
import { loadPlannerProfile } from '../lib/roles'
import { fetchPackages, itemAmounts, packageTotals } from '../lib/packages'
import type { PackageDish, PackageItem, PackageWithItems } from '../lib/packages'
import CategoryField from '../components/CategoryField'
import AccountMenu from '../components/AccountMenu'
import ConfirmDialog from '../components/ConfirmDialog'
import Modal from '../components/Modal'

const DEFAULT_GUESTS = 100

type Deleting =
  { kind: 'package'; pkg: PackageWithItems } | { kind: 'item'; item: PackageItem } | { kind: 'dish'; dish: PackageDish }

// /paquetes — catálogo del planner. Se aplica a una boda al crearla o desde sus Gastos.
export default function Packages() {
  const { user } = useAuth()
  const [business, setBusiness] = useState<string | null | undefined>(undefined)
  const [packages, setPackages] = useState<PackageWithItems[] | null>(null)
  const [currency, setCurrency] = useState('MXN')
  const [guests, setGuests] = useState(String(DEFAULT_GUESTS))
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [packageForm, setPackageForm] = useState<PackageWithItems | 'new' | null>(null)
  const [itemForm, setItemForm] = useState<{ pkg: PackageWithItems; item: PackageItem | null } | null>(null)
  const [dishForm, setDishForm] = useState<{ pkg: PackageWithItems; dish: PackageDish | null } | null>(null)
  const [duplicating, setDuplicating] = useState<PackageWithItems | null>(null)
  const [deleting, setDeleting] = useState<Deleting | null>(null)
  const [busy, setBusy] = useState(false)
  const [dialogError, setDialogError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    Promise.all([
      loadPlannerProfile(user.id),
      fetchPackages(),
      // Los montos se muestran en la moneda de sus bodas
      supabase.from('weddings').select('currency').eq('planner_id', user.id).limit(1),
    ]).then(([profile, res, wed]) => {
      if (cancelled) return
      setBusiness(profile.profile?.business_name ?? null)
      if (res.error) setError(res.error)
      else setPackages(res.packages)
      if (wed.data?.[0]?.currency) setCurrency(wed.data[0].currency)
    })
    return () => {
      cancelled = true
    }
  }, [user, reloadKey])

  const reload = () => setReloadKey((k) => k + 1)
  const money = (n: number) => formatMoney(n, currency)
  const guestCount = Math.max(Number(guests) || 0, 0)

  if (business === null) return <Navigate to="/weddings" replace />

  async function confirmDelete() {
    if (!deleting) return
    setBusy(true)
    setDialogError(null)
    const { error } =
      deleting.kind === 'package'
        ? await supabase.from('planner_packages').delete().eq('id', deleting.pkg.id)
        : deleting.kind === 'item'
          ? await supabase.from('planner_package_items').delete().eq('id', deleting.item.id)
          : await supabase.from('planner_package_dishes').delete().eq('id', deleting.dish.id)
    setBusy(false)
    if (error) return setDialogError(error.message)
    setDeleting(null)
    reload()
  }

  return (
    <div className="weddings-page packages-page">
      <header className="app-header">
        <div className="top-bar">
          <Link to="/weddings" className="back-link">
            ← Mis bodas
          </Link>
          <AccountMenu />
        </div>
        <h1>Paquetes</h1>
        <p className="wedding-subline">
          <PackageIcon size={14} aria-hidden /> Tu catálogo{business ? ` · ${business}` : ''}
        </p>
      </header>

      <main className="app-main">
        {error && <p className="error">{error}</p>}
        {!packages && !error && <p className="page-loading">Cargando...</p>}

        {packages && packages.length === 0 && (
          <section className="card empty-state">
            <div className="icon-bubble icon-gold">
              <PackageIcon size={22} />
            </div>
            <h3>Arma tu primer paquete</h3>
            <p className="card-caption">
              Agrupa los servicios que ofreces con su precio y tu costo. Al crear una boda eliges el paquete y sus
              servicios quedan cargados; después ajustas lo que esa pareja necesite.
            </p>
            <button type="button" className="btn-icon" onClick={() => setPackageForm('new')}>
              <Plus size={18} /> Nuevo paquete
            </button>
          </section>
        )}

        {packages && packages.length > 0 && (
          <>
            <div className="page-head">
              <label className="guests-calc">
                Calcular con
                <input
                  type="number"
                  min="0"
                  value={guests}
                  onChange={(e) => setGuests(e.target.value)}
                  aria-label="Invitados para calcular"
                />
                invitados
              </label>
              <button type="button" className="btn-icon" onClick={() => setPackageForm('new')}>
                <Plus size={18} /> Nuevo paquete
              </button>
            </div>

            <ul className="package-list">
              {packages.map((pkg) => {
                const t = packageTotals(pkg.items, guestCount, pkg.min_guests)
                return (
                  <li key={pkg.id} className="card package-card">
                    <header className="card-head">
                      <div>
                        <h3>{pkg.name}</h3>
                        {pkg.description && <p className="card-caption">{pkg.description}</p>}
                      </div>
                      <div className="package-figure">
                        <strong className="card-figure">{money(t.price)}</strong>
                        {t.perGuest && (
                          <small>
                            con {Math.max(guestCount, pkg.min_guests ?? 0)} invitados
                            {pkg.min_guests != null && guestCount < pkg.min_guests && ' (mínimo)'}
                          </small>
                        )}
                        {pkg.min_guests != null && (!t.perGuest || guestCount >= pkg.min_guests) && (
                          <small>Mínimo {pkg.min_guests} invitados</small>
                        )}
                        {t.couplePays > 0 && <small>+ {money(t.couplePays)} que paga la pareja</small>}
                      </div>
                    </header>

                    {pkg.items.length === 0 ? (
                      <p className="card-caption">Aún no tiene servicios.</p>
                    ) : (
                      <ul className="package-items">
                        {pkg.items.map((item) => {
                          const a = itemAmounts(item, guestCount, pkg.min_guests)
                          const perGuest = item.pricing_model === 'per_guest'
                          return (
                            <li key={item.id}>
                              <button
                                type="button"
                                className="package-item"
                                onClick={() => setItemForm({ pkg, item })}
                                aria-label={`Editar ${item.concept}`}
                              >
                                <span className="package-item-main">
                                  <strong>{item.concept}</strong>
                                  <small>
                                    {[
                                      item.couple_pays && 'Lo paga la pareja',
                                      perGuest ? `${money(item.amount)} por invitado` : null,
                                      item.category,
                                      item.settle_days_before_event != null &&
                                        `liquidar ${item.settle_days_before_event} días antes`,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </small>
                                </span>
                                <span className="package-item-amounts">
                                  <strong>{money(a.price)}</strong>
                                  {a.cost != null && <small>costo {money(a.cost)}</small>}
                                </span>
                                <Pencil size={14} className="package-item-edit" aria-hidden />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                onClick={() => {
                                  setDialogError(null)
                                  setDeleting({ kind: 'item', item })
                                }}
                                aria-label={`Quitar ${item.concept}`}
                                title="Quitar del paquete"
                              >
                                <Trash2 size={15} />
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    )}

                    <div className="card-foot">
                      <span>
                        {t.cost != null ? (
                          <>
                            Tu costo <strong>{money(t.cost)}</strong> · Margen{' '}
                            <strong className={t.price - t.cost < 0 ? 'text-danger' : 'text-ok'}>
                              {money(t.price - t.cost)}
                              {t.price > 0 && ` (${Math.round(((t.price - t.cost) / t.price) * 100)}%)`}
                            </strong>
                          </>
                        ) : pkg.items.length > 0 ? (
                          'Agrega tu costo a cada servicio para ver el margen'
                        ) : null}
                      </span>
                      <button type="button" className="link card-link" onClick={() => setItemForm({ pkg, item: null })}>
                        + Agregar servicio
                      </button>
                    </div>

                    {/* Platillos: al aplicar el paquete pasan al banquete de la boda */}
                    <div className="package-dishes">
                      <h4>
                        <UtensilsCrossed size={15} aria-hidden /> Banquete
                      </h4>
                      {pkg.dishes.length === 0 ? (
                        <p className="card-caption">Sin platillos. Agrégalos para que pasen al banquete de la boda.</p>
                      ) : (
                        <ul className="package-items">
                          {pkg.dishes.map((d) => (
                            <li key={d.id}>
                              <button
                                type="button"
                                className="package-item"
                                onClick={() => setDishForm({ pkg, dish: d })}
                                aria-label={`Editar el platillo ${d.name}`}
                              >
                                <span className="package-item-main">
                                  <strong>{d.name}</strong>
                                  {d.description && <small>{d.description}</small>}
                                </span>
                                <span className="package-item-amounts">
                                  {d.price != null && <strong>{money(d.price)}</strong>}
                                </span>
                                <Pencil size={14} className="package-item-edit" aria-hidden />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                onClick={() => {
                                  setDialogError(null)
                                  setDeleting({ kind: 'dish', dish: d })
                                }}
                                aria-label={`Quitar el platillo ${d.name}`}
                                title="Quitar platillo"
                              >
                                <Trash2 size={15} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <button type="button" className="link card-link" onClick={() => setDishForm({ pkg, dish: null })}>
                        + Agregar platillo
                      </button>
                    </div>

                    <div className="package-actions-row">
                      <button type="button" className="secondary btn-sm btn-icon" onClick={() => setPackageForm(pkg)}>
                        <Pencil size={15} aria-hidden /> Editar paquete
                      </button>
                      <button type="button" className="secondary btn-sm btn-icon" onClick={() => setDuplicating(pkg)}>
                        <Copy size={15} aria-hidden /> Duplicar
                      </button>
                      <button
                        type="button"
                        className="link danger-link"
                        onClick={() => {
                          setDialogError(null)
                          setDeleting({ kind: 'package', pkg })
                        }}
                      >
                        <Trash2 size={15} aria-hidden /> Borrar paquete
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </main>

      <Modal
        open={packageForm !== null}
        onClose={() => setPackageForm(null)}
        title={packageForm === 'new' ? 'Nuevo paquete' : 'Editar paquete'}
      >
        {packageForm !== null && (
          <PackageForm
            pkg={packageForm === 'new' ? null : packageForm}
            bases={(packages ?? []).filter((p) => p.items.length > 0)}
            nextPosition={packages?.length ?? 0}
            onCancel={() => setPackageForm(null)}
            onSaved={(created) => {
              setPackageForm(null)
              reload()
              // Recién creado: directo a su primer servicio
              if (created) setItemForm({ pkg: { ...created, items: [] }, item: null })
            }}
          />
        )}
      </Modal>

      <Modal
        open={itemForm !== null}
        onClose={() => setItemForm(null)}
        title={itemForm?.item ? 'Editar servicio' : 'Nuevo servicio'}
        subtitle={itemForm ? `Paquete ${itemForm.pkg.name}` : undefined}
      >
        {itemForm && (
          <ItemForm
            packageId={itemForm.pkg.id}
            item={itemForm.item}
            nextPosition={itemForm.pkg.items.length}
            guests={guestCount}
            minGuests={itemForm.pkg.min_guests}
            categories={[
              ...new Set(
                (packages ?? []).flatMap((p) => p.items.map((i) => i.category)).filter((c): c is string => !!c),
              ),
            ]}
            money={money}
            onCancel={() => setItemForm(null)}
            onSaved={() => {
              setItemForm(null)
              reload()
            }}
          />
        )}
      </Modal>

      <Modal
        open={dishForm !== null}
        onClose={() => setDishForm(null)}
        title={dishForm?.dish ? 'Editar platillo' : 'Nuevo platillo'}
        subtitle={dishForm ? `Paquete ${dishForm.pkg.name}` : undefined}
      >
        {dishForm && (
          <DishForm
            packageId={dishForm.pkg.id}
            dish={dishForm.dish}
            nextPosition={dishForm.pkg.dishes.length}
            onCancel={() => setDishForm(null)}
            onSaved={() => {
              setDishForm(null)
              reload()
            }}
          />
        )}
      </Modal>

      <Modal open={duplicating !== null} onClose={() => setDuplicating(null)} title="Duplicar paquete">
        {duplicating && (
          <DuplicateForm
            pkg={duplicating}
            onCancel={() => setDuplicating(null)}
            onSaved={() => {
              setDuplicating(null)
              reload()
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title={
          deleting?.kind === 'package'
            ? `¿Borrar ${deleting.pkg.name}?`
            : deleting?.kind === 'dish'
              ? '¿Quitar este platillo?'
              : '¿Quitar este servicio?'
        }
        confirmLabel={deleting?.kind === 'package' ? 'Borrar paquete' : 'Quitar'}
        danger
        busy={busy}
        error={dialogError}
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      >
        <p>
          {deleting?.kind === 'package'
            ? 'Se borra del catálogo. Las bodas donde ya lo aplicaste conservan sus servicios.'
            : `${deleting?.kind === 'item' ? deleting.item.concept : deleting?.kind === 'dish' ? deleting.dish.name : ''} sale del paquete. Las bodas donde ya lo aplicaste no cambian.`}
        </p>
      </ConfirmDialog>
    </div>
  )
}

function PackageForm(props: {
  pkg: PackageWithItems | null
  /** Paquetes de los que se puede partir al crear uno nuevo */
  bases: PackageWithItems[]
  nextPosition: number
  onCancel: () => void
  onSaved: (created: PackageWithItems | null) => void
}) {
  const { pkg, bases, nextPosition, onCancel, onSaved } = props
  const [name, setName] = useState(pkg?.name ?? '')
  const [description, setDescription] = useState(pkg?.description ?? '')
  const [minGuests, setMinGuests] = useState(pkg?.min_guests?.toString() ?? '')
  const [baseId, setBaseId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const base = bases.find((b) => b.id === baseId)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const row = {
      name: name.trim(),
      description: description.trim() || null,
      min_guests: Number(minGuests) > 0 ? Math.floor(Number(minGuests)) : null,
    }
    if (pkg) {
      const { error } = await supabase.from('planner_packages').update(row).eq('id', pkg.id)
      setBusy(false)
      if (error) return setError(error.message)
      return onSaved(null)
    }
    if (base) {
      // Copia los servicios del paquete base; nombre y descripción son los de este formulario
      const { data: newId, error } = await supabase.rpc('duplicate_package', { p_package: base.id, p_name: row.name })
      if (!error && newId) {
        await supabase
          .from('planner_packages')
          .update({
            description: row.description ?? base.description,
            min_guests: row.min_guests ?? base.min_guests,
            position: nextPosition,
          })
          .eq('id', newId)
      }
      setBusy(false)
      if (error) return setError(error.message)
      return onSaved(null)
    }
    const { data, error } = await supabase
      .from('planner_packages')
      .insert({ ...row, position: nextPosition })
      .select()
      .single()
    setBusy(false)
    if (error) return setError(error.message)
    onSaved({ ...data, items: [], dishes: [] })
  }

  return (
    <form onSubmit={save} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        <label>
          Nombre
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Paquete Oro"
            required
            data-autofocus
          />
        </label>
        <label>
          Descripción
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Opcional: para quién es, qué incluye..."
          />
        </label>
        <label>
          Mínimo de invitados
          <input
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={minGuests}
            onChange={(e) => setMinGuests(e.target.value)}
            placeholder="Opcional"
          />
          <span className="field-hint">
            Lo que cobras por invitado se calcula con al menos este número, aunque la pareja tenga menos invitados.
          </span>
        </label>
        {!pkg && bases.length > 0 && (
          <label>
            Partir de
            <select value={baseId} onChange={(e) => setBaseId(e.target.value)}>
              <option value="">Paquete vacío</option>
              {bases.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.items.length} {b.items.length === 1 ? 'servicio' : 'servicios'})
                </option>
              ))}
            </select>
            <span className="field-hint">
              {base
                ? `Se copian sus servicios con precios y costos; después ajustas lo que cambie. ${base.name} no se modifica.`
                : 'Opcional: copia los servicios de otro paquete para no empezar de cero.'}
            </span>
          </label>
        )}
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={busy || !name.trim()}>
          {busy ? 'Guardando...' : pkg ? 'Guardar' : base ? 'Crear con sus servicios' : 'Crear paquete'}
        </button>
      </footer>
    </form>
  )
}

function DuplicateForm({
  pkg,
  onCancel,
  onSaved,
}: {
  pkg: PackageWithItems
  onCancel: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(`${pkg.name} (copia)`)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const { error } = await supabase.rpc('duplicate_package', { p_package: pkg.id, p_name: name.trim() })
    setBusy(false)
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <form onSubmit={save} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        <p className="form-note">Copia sus {pkg.items.length} servicios para armar una variante sin empezar de cero.</p>
        <label>
          Nombre del nuevo paquete
          <input value={name} onChange={(e) => setName(e.target.value)} required data-autofocus />
        </label>
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={busy || !name.trim()}>
          {busy ? 'Duplicando...' : 'Duplicar'}
        </button>
      </footer>
    </form>
  )
}

function ItemForm(props: {
  packageId: string
  item: PackageItem | null
  nextPosition: number
  guests: number
  minGuests: number | null
  categories: string[]
  money: (n: number) => string
  onCancel: () => void
  onSaved: () => void
}) {
  const { packageId, item, nextPosition, money, categories, onCancel, onSaved } = props
  // Lo que se cobra por invitado usa el mínimo del paquete si hay más invitados de prueba que eso
  const guests = Math.max(props.guests, props.minGuests ?? 0)
  const [concept, setConcept] = useState(item?.concept ?? '')
  const [category, setCategory] = useState(item?.category ?? '')
  const [model, setModel] = useState(item?.pricing_model ?? 'fixed')
  const [amount, setAmount] = useState(item?.amount?.toString() ?? '')
  const [cost, setCost] = useState(item?.internal_cost?.toString() ?? '')
  const [settle, setSettle] = useState(item?.settle_days_before_event?.toString() ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [couplePays, setCouplePays] = useState(item?.couple_pays ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const perGuest = model === 'per_guest'

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const row = {
      concept: concept.trim(),
      category: category.trim() || null,
      pricing_model: model,
      amount: Number(amount) || 0,
      // Si lo paga la pareja no es ingreso del planner: no lleva costo
      internal_cost: cost === '' || couplePays ? null : Number(cost),
      settle_days_before_event: settle === '' ? null : Number(settle),
      notes: notes.trim() || null,
      couple_pays: couplePays,
    }
    const { error } = item
      ? await supabase.from('planner_package_items').update(row).eq('id', item.id)
      : await supabase.from('planner_package_items').insert({ ...row, package_id: packageId, position: nextPosition })
    setBusy(false)
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <form onSubmit={save} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        <div className="form-grid">
          <label className="span-2">
            Concepto
            <input
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Coordinación, banquete, decoración..."
              required
              data-autofocus
            />
          </label>
          <CategoryField value={category} onChange={setCategory} existing={categories} />
          <label>
            Modelo de precio
            <select value={model} onChange={(e) => setModel(e.target.value === 'per_guest' ? 'per_guest' : 'fixed')}>
              <option value="fixed">Monto fijo</option>
              <option value="per_guest">Por invitado</option>
            </select>
          </label>
          <label>
            {perGuest ? 'Precio por invitado' : 'Precio'}
            <input
              type="number"
              step="0.01"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </label>
          {!couplePays && (
            <label>
              Tu costo{perGuest ? ' por invitado' : ''}
              <input
                type="number"
                step="0.01"
                min="0"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="Opcional · la pareja no lo ve"
              />
            </label>
          )}
          {perGuest && amount && (
            <p className="form-note span-2">
              = {money(Number(amount) * guests)} con {guests} invitados
              {cost && !couplePays && ` · tu costo ${money(Number(cost) * guests)}`}
            </p>
          )}
          <label>
            Liquidar días antes de la boda
            <input
              type="number"
              min="0"
              value={settle}
              onChange={(e) => setSettle(e.target.value)}
              placeholder="Opcional"
            />
          </label>
          <label>
            Notas
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Qué incluye, condiciones..." />
          </label>
        </div>
        {/* Ya no se ofrece en paquetes (se marca por servicio en cada boda); solo para desmarcar los que ya lo traían */}
        {item?.couple_pays && (
          <div className="check-row">
            <input
              id="pkg-couple-pays"
              type="checkbox"
              checked={couplePays}
              onChange={(e) => setCouplePays(e.target.checked)}
              aria-describedby="pkg-couple-pays-hint"
            />
            <div>
              <label htmlFor="pkg-couple-pays">Lo paga la pareja directo al proveedor</label>
              <small id="pkg-couple-pays-hint">
                Como la misa o los souvenirs: lo coordinas, pero no es cobro tuyo. Al aplicar el paquete queda como
                gasto de la pareja (ella registra sus pagos y tú los ves) y no suma al precio del paquete. Ahora esto se
                marca dentro de cada boda; desmárcalo aquí para que el paquete solo tenga lo que tú cobras.
              </small>
            </div>
          </div>
        )}
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={busy}>
          {busy ? 'Guardando...' : item ? 'Guardar' : 'Agregar servicio'}
        </button>
      </footer>
    </form>
  )
}

// Platillo del paquete: al aplicarlo a una boda pasa a su banquete (si aún no tiene uno con ese nombre)
function DishForm(props: {
  packageId: string
  dish: PackageDish | null
  nextPosition: number
  onCancel: () => void
  onSaved: () => void
}) {
  const { packageId, dish, nextPosition, onCancel, onSaved } = props
  const [name, setName] = useState(dish?.name ?? '')
  const [description, setDescription] = useState(dish?.description ?? '')
  const [price, setPrice] = useState(dish?.price?.toString() ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const row = {
      name: name.trim(),
      description: description.trim() || null,
      price: price === '' ? null : Number(price),
    }
    const { error } = dish
      ? await supabase.from('planner_package_dishes').update(row).eq('id', dish.id)
      : await supabase.from('planner_package_dishes').insert({ ...row, package_id: packageId, position: nextPosition })
    setBusy(false)
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <form onSubmit={save} className="modal-form">
      <div className="modal-body">
        {error && <p className="error">{error}</p>}
        <label>
          Platillo
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Filete de res, pasta..."
            required
            data-autofocus
          />
        </label>
        <label>
          Descripción
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Opcional: guarnición, salsa..."
          />
        </label>
        <label>
          Precio por platillo
          <input
            type="number"
            step="0.01"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Opcional"
          />
        </label>
      </div>
      <footer className="modal-foot">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={busy || !name.trim()}>
          {busy ? 'Guardando...' : dish ? 'Guardar' : 'Agregar platillo'}
        </button>
      </footer>
    </form>
  )
}
