---
id: T-0045
titulo: Verificar contra el tenant los ids de las líneas de documentos de compra (SEC-04)
fase: F4-lanzamiento
tipo: security
feature: F-PROC
prioridad: P1
estado: preparado
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [security, backend, qa, security]
rama: fix/T-0045-fk-cruzadas-lineas
depende_de: [T-0041]
---

# T-0045 · FK cruzadas entre talleres en líneas de documentos (SEC-04)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0045`.
¿Por qué esta configuración? Aislamiento entre talleres (regla crítica 1) en varios servicios de compras.

## Objetivo

Las líneas de solicitudes de compra, recepciones y facturas de proveedor aceptan `workOrderId`, `vehicleId` y `materialId` sin comprobar que son del taller, y luego leen datos de ese registro: un usuario puede enlazar y leer datos de otro taller. Verificar cada id contra el tenant del JWT antes de escribir.

## Contexto mínimo (leer solo esto)

- `docs/architecture/security.md` SEC-04 y la regla «todo id que llegue del cliente se verifica contra el tenant».
- `apps/backend/src/purchase-requests/purchase-requests.service.ts:147,219,256`, `src/goods-receipts/goods-receipts.service.ts:273,552`, `src/supplier-invoices/supplier-invoices.service.ts:226,505` (líneas de `security.md`; pueden haberse movido).
- Revisar también rectificativas y devoluciones de proveedor y pedidos de compra, que comparten forma de línea.
- Hallado en la revisión de seguridad de T-0060 (2026-12-12), que hay que cubrir aquí:
  - `supplier-rectification-invoices.service.ts:137-138` (create) y `:203-205` (update): `supplierInvoiceLineId` y `supplierReturnLineId` se guardan sin comprobar el tenant, y en el update tampoco se comprueba `materialId`. Además, `getOne` incluye `supplierInvoiceLine` y `supplierReturnLine` (`:24-32`, `:44-52`), así que se lee la línea de otro taller.
  - `supplier-returns.service.ts:134-143` y `:250-256`: `workOrderId` y `vehicleId` de línea sin verificar.
  - `purchase-requests.service.ts`: `vehicleId` y `materialId` de línea sin verificar (`:154-155`, `:253-260`, `:293-297`).
- `apps/backend/src/security/tenant-isolation.spec.ts` como patrón de test con guards reales.

## Requisitos / criterios de aceptación

- [ ] Cada id de línea (`workOrderId`, `vehicleId`, `materialId`, `inventoryItemId`, `supplierProductId` o los que haya) se comprueba en una consulta con `tenantId` antes de crear o actualizar; si no es del taller, 404 sin escribir nada.
- [ ] Un helper compartido (p. ej. `assertBelongsToTenant`) si evita repetir; en una transacción cuando la escritura lo es.
- [ ] Barrido: `grep` de los demás servicios con líneas para descartar el mismo patrón; lo que aparezca se arregla aquí o se anota.
- [ ] Tests: por documento, una línea con id de otro taller → 404 y ninguna escritura; control positivo con id propio. Test que reproduce la lectura cruzada (regla 8).
- [ ] Docs: SEC-04 cerrado en `security.md`.
- [ ] Changelog (Seguridad): «Las líneas de compras, recepciones y facturas de proveedor solo admiten datos del propio taller.»

## Fuera de alcance

- Cambiar la forma de los documentos o la UI.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **security**: inventario de todos los ids de línea sin verificar.
2. **backend**: verificación y helper.
3. **qa**: tests de aislamiento.
4. **security**: revisión final.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
```
