---
id: T-0060
titulo: Formularios lote 2 — compras, inventario, materiales, proveedores y plantillas
fase: F4-lanzamiento
tipo: refactor
feature: F-PROC
prioridad: P2
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0060-formularios-lote-2
depende_de: [T-0058, T-0059]
---

# T-0060 · Formularios lote 2 — compras, inventario, materiales, proveedores y plantillas

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0060`.
¿Por qué esta configuración? Es el lote con más backend: **ningún DTO de este lote tiene `@MaxLength`** (unos 50 ficheros de DTO en 13 módulos), 23 formularios (~4.500 líneas) con documentos de varias líneas y dinero. Opus orquesta y reparte en agentes, como en T-0059 (que salió bien con una sola tarea, D-378); `security` revisa al final porque se tocan DTO de documentos con dinero y FK cruzadas. Si el contexto se llena, el `log.md` es la memoria: migrar por grupos y anotar cada fichero hecho.

## Objetivo

Migrar los formularios de compras, inventario, materiales, proveedores y plantillas al patrón de T-0058 (react-hook-form + zod): error marcado y explicado en su campo, validación al salir del campo, foco y scroll al primer error al guardar, contador «N/máx.» con `maxLength` igual al `@MaxLength` del DTO, y errores del servidor en su campo y en español. Los DTO reciben sus límites en esta misma tarea (ADR 0009 § 9). Además, el ajuste de stock, hoy copiado en tres sitios, pasa a un único formulario.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0009-formularios-rhf-zod.md` — receta «Migrar un formulario» y `applyServerErrors` con `fieldMap`.
- `docs/work/F4-lanzamiento/E-07-errores-produccion/T-0059-formularios-lote-1/log.md` — **imprescindible**: decisiones D-380 (límites) y D-381 (ediciones inline, `useDirtyGuard` con `isDirty` de RHF, `FormEntityPicker`), los helpers creados y los 4 bugs que apareció al migrar (fieldMap que devolvía `path` para campos desconocidos y perdía el error; `revalidate*` leyendo `formState.touchedFields` en vez de `getFieldState`; selector fuera de `FormField` cuyo error no se veía).
- `docs/work/F4-lanzamiento/E-07-errores-produccion/README.md` § «Formularios por migrar», lote 2, y «Casos especiales».
- Helpers ya hechos que hay que **reutilizar**, no reescribir: `apps/frontend/src/shared/forms/{decimal-fields,number-fields}.ts` (`decimalString`, `intString`), `shared/ui/number-form-field.tsx`, `shared/ui/form-entity-picker.tsx`, `components/ui/form.tsx` (`TextFormField`, `FormCharCount`).
- Modelos a copiar: `features/vehicles/components/create-vehicle-form.tsx` + `model/vehicle-form-schema.ts`; para arrays de líneas, `features/appointments/components/appointment-form.tsx` y `workOrders/components/create-work-order-form.tsx`.
- Backend: `apps/backend/src/common/pipes/lote-1-limits.spec.ts` (patrón de test: 201 caracteres falla, 200 pasa) y `validation.pipe.ts`. DTO sin límites en `purchase-requests/`, `purchase-orders/` (líneas en `PurchaseOrderLineInputDto`, `create-purchase-order.dto.ts:27-123`), `goods-receipts/`, `supplier-invoices/`, `supplier-rectification-invoices/`, `supplier-returns/`, `suppliers/`, `materials/`, `inventory/`, `service-templates/` y `inspections/dto/` (plantillas, secciones y puntos). `shelves/dto/shelves.dto.ts` ya tiene 3 límites.
- Ajuste de stock repetido: `inventory/components/adjust-stock-form.tsx`, el modal de `inventory/components/inventory-catalog-section.tsx:78-115` y el de `inventory/pages/inventory-item-detail-page.tsx:385-460`; los dos últimos enseñan `error.message` en crudo (`inventory-catalog-section.tsx:184`, `inventory-item-detail-page.tsx:429`).

## Alcance (rutas relativas a `apps/frontend/src/features/`)

**Compras y facturas** (documentos con líneas y dinero; los más grandes):

| Fichero | DTO | Notas |
|---|---|---|
| `purchaseRequests/components/purchase-request-editor-dialog.tsx` (625 l.) | `Create/UpdatePurchaseRequestDto` | Dividir el fichero al migrarlo (regla de ≤ 600 líneas de la deuda UI) |
| `suppliers/pages/supplier-purchase-requests-page.tsx` | `ConvertPurchaseRequestDto` | Sin texto: proveedor por línea obligatorio |
| `purchaseOrders/components/purchase-order-editor-dialog.tsx` | `Create/UpdatePurchaseOrderDto` | Array `lines` |
| `goodsReceipts/components/goods-receipt-editor-dialog.tsx` | `Create/UpdateGoodsReceiptDto` | Array de líneas |
| `supplierInvoices/components/supplier-invoice-editor-dialog.tsx` (465 l.) | `Create/UpdateSupplierInvoiceDto` | Importes con `@Matches` decimal; dividir |
| `supplierInvoices/components/link-receipts-dialog.tsx` | `LinkSupplierInvoiceReceiptsDto` | Sin texto: al menos un albarán |
| `supplierRectificationInvoices/components/supplier-rectification-invoice-editor-dialog.tsx` | `Create/UpdateSupplierRectificationInvoiceDto` | Importes |
| `supplierReturns/components/supplier-return-editor-dialog.tsx` | `Create/UpdateSupplierReturnDto` | Array de líneas |
| `suppliers/components/create-supplier-form.tsx` | `Create/UpdateSupplierDto` | Datos de contacto: email, teléfono, NIF |

**Materiales e inventario:**

| Fichero | DTO | Notas |
|---|---|---|
| `materials/components/create-material-form.tsx` y `edit-material-form.tsx` | `CreateMaterialDto` / `UpdateMaterialDto` | Comparten `material-form-fields.tsx` (298 l.) y `material-type-fields.tsx`: un solo esquema. Precios y porcentajes con `decimalString`; medidas de neumático ≥ 1 |
| `inventory/components/adjust-stock-form.tsx` + modales de `inventory-catalog-section.tsx` y `inventory-item-detail-page.tsx` | `AdjustInventoryDto` | **Unificar en un solo formulario** (`adjust-stock-form`) y que los dos sitios lo usen. `delta` con `@Matches` decimal; nota con límite |
| `inventory/components/category-manager.tsx` (2 formularios) | `Create/UpdateInventoryCategoryDto`, `…SubcategoryDto` | Categoría y subcategoría |
| `inventory/components/supplier-product-panel.tsx` | `Create/UpdateSupplierProductDto` | |
| `shelves/components/shelves-manager.tsx` | `shelves.dto.ts` | código 40 (el front ya lo pone): pasar a `TextFormField` |

**Plantillas:**

| Fichero | DTO | Notas |
|---|---|---|
| `serviceTemplates/components/service-template-editor-dialog.tsx` | `Create/UpdateServiceTemplateDto` | Con los editores de M.O. y materiales (`service-template-labors-editor.tsx`, `service-template-parts-editor.tsx`, controlados y con `Controller` + prop `errors`, ADR 0009 § 10) |
| `serviceTemplates/components/apply-service-template-dialog.tsx` | `ApplyServiceTemplateDto` | Sin texto: plantilla elegida |
| `serviceTemplates/components/save-service-as-template-dialog.tsx` | `SaveServiceAsTemplateDto` | Nombre y descripción |
| `inspectionTemplates/components/inspection-template-editor-dialog.tsx` | DTO de plantilla, sección y punto (`inspections/dto/`) | Arrays anidados: secciones → puntos |
| `workOrderInspections/components/apply-inspection-template-dialog.tsx` | `ApplyInspectionTemplateDto` | Su `<form>` no envía (la acción va en botones). Sin texto; se migra del todo |

> Criterio heredado de D-379: los formularios sin campos de texto también se migran del todo (con `Form`, esquema mínimo, banner y foco).

## Requisitos / criterios de aceptación

- [ ] Los formularios del alcance usan `Form`/`FormField`/`TextFormField` y un esquema zod (`model/<x>-form-schema.ts`, constantes `<FEATURE>_LIMITS` en `model/limits.ts`). Ningún `hasAttemptedSubmit` ni `useState` de campo.
- [ ] **Backend**: cada DTO de la lista gana `@MaxLength` en create **y** update, también en los anidados (líneas de pedido, albarán, devolución y factura, secciones y puntos de inspección, M.O. y materiales de plantilla). Mismos números que el front. Reglas de partida (D-380): nombres 200, notas y descripciones 2000, referencias, unidades, SKU, códigos y categorías 60, email 254, teléfono 50, NIF 20. Columnas `text`: sin migración; si alguna fuera `varchar(n)` más corta, ajustar el límite a la columna. Los números elegidos van al log como D-NNN.
- [ ] Spec backend de límites, al estilo de `lote-1-limits.spec.ts` (p. ej. `lote-2-limits.spec.ts`): un caso por DTO con 201 caracteres que falla y 200 que pasa, incluidos los anidados con la ruta (`lines.0.description`).
- [ ] El ajuste de stock es **un solo formulario** compartido; los dos modales antiguos desaparecen y el error del servidor sale en su campo o en el banner (nunca `error.message` en crudo).
- [ ] Importes, cantidades y porcentajes usan `decimalString`/`NumberFormField` y rechazan lo que el `@Matches` decimal rechazaría, con el error bajo el campo.
- [ ] En los editores con líneas, la validación y el error van por ruta de campo (`lines.N.description`), no con `trigger('lines.N')` (bug conocido de RHF 7.93). El error del servidor `lines.i.*` llega a su fila con `fieldMap`. Foco y scroll a la primera fila con error.
- [ ] Contador y `maxLength` en todo texto con `@MaxLength` del DTO; no deja escribir de más.
- [ ] `fieldMap` devuelve `undefined` (no la ruta) para los campos que no existen en el formulario, para que el error caiga en el banner (bug 1 de T-0059).
- [ ] Se conserva la UX de cada diálogo: «Descartar cambios» con `isDirty` de RHF (D-381), estados de borrador/confirmado de los documentos, bloqueos por estado y el cálculo de totales. Solo cambia cómo se valida y se muestra el error.
- [ ] Los ficheros de más de 600 líneas que se tocan (`purchase-request-editor-dialog.tsx`) acaban por debajo, partidos por responsabilidad (esquema y subcomponentes), sin cambiar su comportamiento.
- [ ] Seguridad (regla 1): no cambia ninguna consulta ni verificación de tenant; `security` confirma que los `@MaxLength` no abren nada y que los campos de ids de los DTO de líneas siguen verificándose contra el tenant (cruce con T-0045).
- [ ] Tests (jsdom, D-325): por formulario con lógica propia, error al salir de un campo, foco en el primer error al enviar, contador en el límite y un `400` con `errors[]` que acaba en su campo; regresión de rutas de array en los editores de líneas; ajuste de stock unificado desde sus dos pantallas.
- [ ] Docs: marcar el lote 2 como hecho en el README de E-07; `node scripts/docs/generate.mjs` si cambian DTO o el mapa del front.
- [ ] Changelog (Mejorado): «Los formularios de compras, facturas de proveedor, inventario, materiales, proveedores y plantillas marcan el error en el campo, enseñan los caracteres que quedan y te llevan al primer error al guardar.» Y, interno: «Ajuste de stock unificado en un solo formulario».

## Fuera de alcance

- Lote 3 (T-0061): ajustes, usuarios, calendario, pantallas TV, elevadores y resto.
- Pipe global y `forbidNonWhitelisted` (T-0047); verificar FK cruzadas de líneas (T-0045).
- Cambiar la lógica de totales, impuestos, estados de documento o inventario.
- Rediseñar la UX de los diálogos.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Si algún límite de partida choca con datos reales (p. ej. descripciones de línea de facturas largas copiadas de PDF), subir esa a 4000. Comprobarlo con la BD local antes de fijar los números.
- Los registros antiguos que superen el nuevo límite darán error en su campo al editarlos: aceptado en T-0058 (D-376), pero avisar en el log de cuáles son.

## Plan sugerido por agente

1. **backend**: `@MaxLength` en todos los DTO del lote, anidados incluidos, y `lote-2-limits.spec.ts`; `pnpm build` y los tests de los módulos tocados.
2. **frontend**, por grupos y anotando cada fichero hecho en el `log.md` (en paralelo si hay agentes libres):
   1. inventario: formulario único de ajuste, categorías, producto de proveedor, estanterías;
   2. materiales y proveedores: `material-form-fields` (esquema compartido), `create-supplier-form`;
   3. plantillas: de servicio (con sus dos editores de líneas), guardar y aplicar, y de inspección (secciones → puntos);
   4. compras: solicitud (dividir), pedido, albarán, devolución, conversión de solicitud;
   5. facturas de proveedor, rectificativa y vincular albaranes.
3. **qa**: tests por grupo, regresión de rutas de array y barrido final (`grep` de `hasAttemptedSubmit`, `error.message` en crudo y `useState` de campo en el alcance).
4. **security**: revisión del diff de DTO y de los formularios con dinero.

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test -- purchase goods-receipts supplier materials inventory shelves service-templates inspections common/pipes
npx eslint src/purchase-requests/dto src/purchase-orders/dto src/goods-receipts/dto src/supplier-invoices/dto src/supplier-rectification-invoices/dto src/supplier-returns/dto src/suppliers/dto src/materials/dto src/inventory/dto src/service-templates/dto src/inspections/dto   # sin --fix
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Barrido: no quedan hasAttemptedSubmit ni error.message en crudo en el alcance
grep -rn "hasAttemptedSubmit" apps/frontend/src/features/{purchaseRequests,purchaseOrders,goodsReceipts,supplierInvoices,supplierRectificationInvoices,supplierReturns,suppliers,materials,inventory,shelves,serviceTemplates,inspectionTemplates,workOrderInspections}/ || echo "limpio"
# Docker local: pedido con una descripción de 201 caracteres; factura con un importe «abc»; ajuste de stock desde el catálogo y desde la ficha del artículo; plantilla de inspección con un punto sin nombre
```
