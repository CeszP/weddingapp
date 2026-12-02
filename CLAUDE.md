# App de boda

Webapp genérica para que una pareja organice su boda. Cualquier pareja debe poder usarla: no hardcodear datos de nadie.

## Stack
React + Vite + TypeScript, Supabase (Auth, Postgres con RLS, Storage), despliegue en Vercel.
El dueño del proyecto (César) prefiere diffs/snippets concretos en vez de reescribir archivos completos, y respuestas directas sin rodeos. Idioma: español.

## Alcance por fases
1. **Dinero** (empezar aquí): presupuesto, gastos, pagos, vencimientos, quién pagó qué.
2. **Invitados**: lista, pases por familia, confirmaciones (RSVP).
3. **Mesas**: asignación de invitados confirmados.
4. **Día de la boda**: QR para invitados sin registro (solo nombre), subida de fotos, juego de espías con misiones secretas por QR, galería.
5. **Luna de miel**: presupuesto, reservas, pendientes (es un presupuesto aparte de la boda).

Las fotos de invitados pueden llenar rápido el plan gratuito: comprimir en el cliente antes de subir, o usar Cloudflare R2.

## Decisiones de diseño (ya tomadas)
- Multi-boda: `weddings` + `wedding_members` con RLS por membresía. Quien crea una boda queda como dueño.
- Un gasto es `fixed` (monto total) o `per_guest` (precio por invitado × `guest_estimate`). El total se recalcula al cambiar el número de invitados.
- Terceros que pagan (padrinos, papás): `covered_by` + `covered_amount` en el gasto. El tablero compara `total_budget` contra la suma de `couple_share` (lo que le toca a la pareja) y también muestra el costo total de la boda.
- Un pago con `paid_on` nulo es pendiente. Así el calendario de vencimientos sale de la misma tabla.
- `settle_days_before_event` permite prellenar la fecha de liquidación de un gasto a partir de `event_date`.
- Esquema en `supabase/migrations/0001_init.sql`.

## Pantallas de la fase 1
Login, crear/seleccionar boda, tablero (presupuesto, pagado, pendiente, margen, costo total), lista de gastos con sus pagos, vista de próximos vencimientos.

## Caso de prueba (datos reales, solo para probar; no meterlos al código)
Boda el 16 oct 2027, ~200 invitados, presupuesto de la pareja $230,000.
- Contrato Julio's (salón, banquete, mantelería, refrescos, tequila): per_guest $1,125, liquidar 15 días antes; abonado $5,000.
- Misa: fixed $4,000; apartada con $1,000; restantes $3,000 posiblemente cubiertos por padrinos de velación.
- Barra de bebidas: fixed $24,000, cubierta por la mamá.
- Sin cotizar: flores, música/DJ, foto y video, invitaciones, vestuario, alianzas.
