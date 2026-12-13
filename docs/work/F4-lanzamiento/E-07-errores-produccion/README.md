---
id: E-07
titulo: Errores vistos en producción (formularios, citas, sesión, asistente e ICS)
fase: F4-lanzamiento
features: [F-APPT, F-AUTH, F-VOICE, F-CAL, F-CFG]
estado: hecho
creado: 2026-12-12
---

# E-07 · Errores vistos en producción

## Objetivo

Corregir lo que el usuario encontró usando la app en el taller real: formularios que dejan escribir de más y avisan tarde, en inglés y al final; citas sin hora que exigen un interruptor; el error «slots.0.label … 120»; la sesión que caduca en silencio y deja la app sin poder hacer nada; el asistente que junta dos trabajos en uno y crea un cliente «asignado»; y la importación de ICS sin selección explícita ni detección de duplicados robusta. Al terminar, todos los formularios siguen un único patrón (react-hook-form + zod) con el error en su campo, y la sesión dura mucho más en la PWA.

## Diagnóstico (causas confirmadas en el código, 2026-12-12)

| # | Problema | Causa |
|---|---|---|
| 1 | Se puede escribir más de 200 caracteres en el nombre del servicio | `apps/frontend/src/features/workOrderServices/components/planned-services-editor.tsx:174-183`: el `<Input>` no lleva `maxLength`. El backend corta en `create-appointment.dto.ts:32-34` (`@MaxLength(200)`) |
| 2 | El error sale abajo y escueto | 51 formularios con `useState` a mano. El error del servidor va al final del cuerpo (`shared/ui/responsive-modal.tsx:113,143`). `getErrorMessage` solo enseña `message[0]`, en crudo y en inglés (`shared/api/http-client.ts:79-97`). No hay FormField, ni validación al salir del campo, ni foco en el primer error |
| 3 | Sin hora exige el interruptor | `features/planning/lib/visits.ts:126`: fecha sin hora y sin `dayOnly` = visita con hora incompleta. Respaldo en el backend: `appointments.service.ts:181-184` |
| 4 | «slots.0.label … 120» | La primera visita sin nombre se envía con el título calculado (`appointment-form.tsx:346-348`, `visits.ts:110`), que puede pasar de 120. `WorkSlotInputDto.label @MaxLength(120)` (`work-slots/dto/work-slots.dto.ts:22-26`). En la BD, `label` no tiene límite |
| 5 | La sesión caduca y la app sigue | Un único JWT de 1 d (`auth/auth.module.ts:17-18`) en localStorage, sin refresh. `httpRequest` no trata el 401 y no hay `onError` global: se ve «Unauthorized» |
| 6a | Persona = «asignado» | `estimations/lib/job-text.ts:168`: `cliente` es un disparador fuerte que acepta minúsculas; `asignado` no está en `NOT_NAME` (174-190); no se detecta la negación |
| 6b | Dos trabajos se juntan en uno | `assistant/lib/assistant-prompt.ts:21`: no hay regla ni ejemplo para separar trabajos (el pipeline sí admite de 1 a 10) |
| 7 | ICS | Ya se deduplica por `importKey = uid@inicioISO`. Huecos: las casillas solo cambian el tipo en bloque; un evento movido se reimporta; no se cruza con las citas manuales; no se deduplica dentro del fichero |

## Decisiones de partida

- Base de formularios: react-hook-form + zod (D-357), con error por campo, validación al salir del campo, foco y scroll al primer error, y contador (D-358).
- Sesión caducada → login automático con vuelta a la página (D-361).
- Sesión larga: renovación automática con refresh rotativo en cookie httpOnly más «Recordarme» (D-359); duraciones en D-360.
- Citas: sin interruptor «Sin hora»; hora vacía = sin hora (D-362). `WorkSlot.label` a 200 (D-363).
- Asistente: separar trabajos distintos y no inventar clientes (D-364).
- ICS: la casilla decide y la detección de duplicados se refuerza; es preventivo, no se han visto duplicados reales (D-365).

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0056 · Sesión caducada → login automático | 401 → limpiar sesión, ir a `/login` con aviso y volver a la página | — | hecho |
| 2 | T-0057 · Citas: hora vacía = sin hora, límites y «slots.0.label» | Sin interruptor, contador 0/200, título y etiqueta dentro del límite | — | hecho |
| 3 | T-0062 · Asistente: varios trabajos y «sin cliente» | «No tengo cliente asignado» sin Persona; «aceite y pastillas» = 2 trabajos | — | hecho |
| 4 | T-0063 · ICS: selección explícita y duplicados robustos | Casilla = importar; detecta importados, movidos, manuales y repetidos | — | hecho |
| 5 | T-0058 · Base de formularios RHF + zod (pilotos: citas, cliente, login) | ADR, `components/ui/form.tsx`, errores del servidor por campo y en español | T-0057 | hecho |
| 6 | T-0059 · Formularios lote 1: taller diario | 20 formularios migrados al patrón y `@MaxLength` en 16 DTO | T-0058 | hecho |
| 7 | T-0060 · Formularios lote 2: compras, inventario y plantillas | 23 formularios migrados, ajuste de stock unificado y `@MaxLength` en 38 DTO | T-0058, T-0059 | hecho |
| 8 | T-0061 · Formularios lote 3: ajustes, usuarios, integraciones y resto | Migrados; ningún `<form>` fuera del patrón (salvo excepciones documentadas) y límites en los DTO que faltan | T-0058, T-0059, T-0060 | hecho |
| 9 | T-0064 · Sesión larga con renovación automática y «Recordarme» | Refresh rotativo, duración según casilla y PWA, logout en servidor | T-0046, T-0056 | hecho |

- `borrador` = depende del diseño de T-0058. Antes de lanzarla, se afina con `/nuevo-prompt T-NNNN`.
- T-0064 va detrás de T-0046 (E-05, revocación por `tokenVersion`), que deja fuera expresamente el refresh y la duración.

## Preguntas abiertas de la épica

- Resuelta en T-0064: duraciones de sesión confirmadas (D-360, tope absoluto 365 d).
- T-0058 decide si el pipe con mensajes estructurados se aplica por controller o ya como pipe global (coordinar con T-0047).

## Formularios por migrar (inventario T-0058)

Recorrido de `apps/frontend/src` el 2026-12-12: todos los `<form>` más los formularios con estado de campos a mano sin `<form>`. Quedan fuera los tres pilotos de T-0058 (`appointment-form.tsx`, `create-customer-form.tsx` y `login-form.tsx`) y los contenedores que solo los envuelven (`schedule-page.tsx`, `receive-vehicle-flow.tsx`, las páginas de clientes y vehículos y `work-order-quick-create-entity-dialog.tsx`). Rutas relativas a `apps/frontend/src/features/`. Patrón y receta: ADR 0009.

«Sin límites» = el DTO no tiene `@MaxLength` en sus textos libres. Según el ADR 0009 § 9, se añade en el backend en la misma tarea del lote. Las reglas numéricas o de formato que ya existen (`@Min`, `@Matches` decimal…) se citan cuando el esquema zod tiene que copiarlas.

### Lote 1 · T-0059 · Taller diario (14 con `<form>` + 6 sin `<form>`) — hecho (T-0059)

| Fichero | Endpoint · DTO | Límites en el DTO |
|---|---|---|
| `agenda/components/agenda-event-form.tsx` | Eventos de agenda · `CreateAgendaEventDto` / `UpdateAgendaEventDto` | título 200, notas 2000, color 40 (el front ya pone `maxLength` 200 en el título) |
| `appointments/components/receive-vehicle-dialog.tsx` | Convertir cita en OT · `ConvertToWorkOrderDto` (+ `WorkOrderConsentSignatureDto`) | título 120, firmante 200. Notas y km sin límite de texto |
| `workflow/components/today/reserve-time-dialog.tsx` | Ninguno (solo calcula minutos para reservar el hueco) | Regla del cliente: de 5 a 1440 min |
| `vehicles/components/create-vehicle-form.tsx` | Vehículos · `CreateVehicleDto` / `UpdateVehicleDto` | Sin límites. Matrícula `@MinLength(4)` (el front ya la refleja), año ≥ 1886, cc ≥ 1, km ≥ 0 |
| `workOrders/components/create-work-order-form.tsx` | Crear OT · `CreateWorkOrderDto` | título 120, trabajos: nombre 200 y descripción 2000, marca y modelo 60 |
| `workOrders/components/invoice-work-order-dialog.tsx` | Facturar OT · sin body | No hay campos que validar; solo el banner del servidor |
| `workOrderServices/components/service-editor-dialog.tsx` | Servicios de OT · `CreateWorkOrderServiceDto` / `UpdateWorkOrderServiceDto` | Sin límites |
| `workOrderServices/components/labor-editor-dialog.tsx` | Mano de obra · `Create/UpdateWorkOrderServiceLaborDto` (y `…LaborDto`) | Sin límites de texto. Solo reglas numéricas |
| `workOrderParts/components/part-editor-dialog.tsx` | Materiales de OT · `CreateWorkOrderPartDto` / `UpdateWorkOrderPartDto` | Sin límites de texto. Importes y cantidades con `@Matches` decimal |
| `workOrderServices/components/delete-service-dialog.tsx` | Borrar servicio | Sin campos de texto (elección de destino) |
| `workOrderServices/components/reorder-services-dialog.tsx` | Reordenar · `ReorderWorkOrderServicesDto` | Sin campos de texto |
| `timeEntries/components/start-timer-modal.tsx` | Fichar · `StartOwnEntryDto` | Sin límites (notas) |
| `timeEntries/components/admin-create-entry-dialog.tsx` | Fichaje manual · `AdminCreateEntryDto` / `UpdateEntryDto` | Sin límites (notas) |
| `assistant/components/reject-draft-modal.tsx` | Rechazar borrador · `RejectDraftDto` | motivo `ASSISTANT_LIMITS.MAX_REASON_LENGTH` (el front ya lo pone) |
| `planning/components/slot-planner-dialog.tsx` *(sin `<form>`)* | Visitas · DTO de `work-slots` | etiqueta 200, notas 1000 |
| `planning/components/work-order-visits-dialog.tsx` *(sin `<form>`)* | Sincronizar visitas · DTO de `work-slots` | etiqueta 200, notas 1000. Usa `VisitsEditor` (ya preparado en T-0058) |
| `workOrders/components/work-order-consent-section.tsx` *(sin `<form>`)* | Firma · `WorkOrderConsentSignatureDto` | firmante 200, texto 4000 |
| `workOrders/components/work-order-title-editor.tsx` *(inline)* | `UpdateWorkOrderDto` | título 120 |
| `workOrders/components/work-order-info-panel.tsx` *(inline)* | `UpdateWorkOrderDto` | Sin límites en notas y km |
| `workOrderServices/components/service-note.tsx` *(inline)* | `UpdateWorkOrderServiceDto` | Sin límites |

### Lote 2 · T-0060 · Compras, inventario y plantillas (22 ficheros con `<form>`, 23 formularios) — hecho (T-0060)

| Fichero | Endpoint · DTO | Límites en el DTO |
|---|---|---|
| `purchaseRequests/components/purchase-request-editor-dialog.tsx` | Solicitudes · `Create/UpdatePurchaseRequestDto` | Sin límites |
| `suppliers/pages/supplier-purchase-requests-page.tsx` | Convertir solicitud · `ConvertPurchaseRequestDto` | Sin campos de texto (proveedor por línea) |
| `purchaseOrders/components/purchase-order-editor-dialog.tsx` | Pedidos · `Create/UpdatePurchaseOrderDto` | Sin límites |
| `goodsReceipts/components/goods-receipt-editor-dialog.tsx` | Albaranes · `Create/UpdateGoodsReceiptDto` | Sin límites |
| `supplierInvoices/components/supplier-invoice-editor-dialog.tsx` | Facturas de proveedor · `Create/UpdateSupplierInvoiceDto` | Sin límites de texto. Importes con `@Matches` decimal |
| `supplierInvoices/components/link-receipts-dialog.tsx` | Vincular albaranes · `LinkSupplierInvoiceReceiptsDto` | Sin campos de texto |
| `supplierRectificationInvoices/components/supplier-rectification-invoice-editor-dialog.tsx` | Rectificativas · `Create/UpdateSupplierRectificationInvoiceDto` | Sin límites de texto |
| `supplierReturns/components/supplier-return-editor-dialog.tsx` | Devoluciones · `Create/UpdateSupplierReturnDto` | Sin límites |
| `suppliers/components/create-supplier-form.tsx` | Proveedores · `CreateSupplierDto` / `UpdateSupplierDto` | Sin límites |
| `materials/components/create-material-form.tsx` | Materiales · `CreateMaterialDto` | Sin límites de texto. Precios y porcentajes con `@Matches` decimal; medidas de neumático ≥ 1 |
| `materials/components/edit-material-form.tsx` | Materiales · `UpdateMaterialDto` | Igual que el anterior (comparten `material-form-fields.tsx`) |
| `inventory/components/adjust-stock-form.tsx` | Ajuste de stock · `AdjustInventoryDto` | Sin límites (nota). `delta` con `@Matches` decimal |
| `inventory/components/inventory-catalog-section.tsx` | Ajuste de stock (modal propio) · `AdjustInventoryDto` | Igual |
| `inventory/pages/inventory-item-detail-page.tsx` | Ajuste de stock (modal propio) · `AdjustInventoryDto` | Igual |
| `inventory/components/category-manager.tsx` (2 formularios) | Categorías y subcategorías · `Create/UpdateInventoryCategoryDto`, `…SubcategoryDto` | Sin límites |
| `inventory/components/supplier-product-panel.tsx` | Producto de proveedor · `Create/UpdateSupplierProductDto` | Sin límites de texto |
| `shelves/components/shelves-manager.tsx` | Estanterías · `shelves.dto.ts` | código 40 (el front ya lo pone) |
| `serviceTemplates/components/service-template-editor-dialog.tsx` | Plantillas de servicio · `Create/UpdateServiceTemplateDto` (+ M.O. y materiales) | Sin límites de texto. Reglas numéricas en M.O. y materiales |
| `serviceTemplates/components/apply-service-template-dialog.tsx` | Aplicar plantilla · `ApplyServiceTemplateDto` | Sin campos de texto |
| `serviceTemplates/components/save-service-as-template-dialog.tsx` | Guardar como plantilla · `SaveServiceAsTemplateDto` | Sin límites |
| `inspectionTemplates/components/inspection-template-editor-dialog.tsx` | Plantillas de inspección · DTO de plantilla, sección y punto | Sin límites |
| `workOrderInspections/components/apply-inspection-template-dialog.tsx` | Aplicar inspección · `ApplyInspectionTemplateDto` | Sin campos de texto. Su `<form>` no envía (la acción va en botones) |

### Lote 3 · T-0061 · Ajustes y resto (12 con `<form>` + 3 sin `<form>`) — hecho (T-0061)

| Fichero | Endpoint · DTO | Límites en el DTO |
|---|---|---|
| `settings/pages/settings-empresa-page.tsx` | Ajustes · `UpdateTenantSettingsDto` | Sin límites en los datos de empresa (solo `timeZone` 64) |
| `settings/pages/settings-agenda-page.tsx` | Ajustes · `UpdateTenantSettingsDto` | Reglas numéricas (`@Min`/`@Max`) |
| `settings/pages/settings-apariencia-page.tsx` | Ajustes · `UpdateTenantSettingsDto` | Sin límites de texto |
| `settings/pages/settings-cleanup-page.tsx` | Purgar datos · `PurgeDataDto` | confirmación 20 |
| `settings/components/company-logo-card.tsx` | Marca · `UpdateBrandingDto` | nombre corto 12, con `message` propio en español (sin caracteres de control) |
| `users/components/tenant-users-manager.tsx` | Usuarios · `CreateTenantUserDto` / `UpdateTenantUserDto` | nombre 120 (el front ya lo pone). Email válido; contraseña `@MinLength(8)` **sin máximo**; productividad 10-100; color `#RRGGBB` |
| `assistant/components/assistant-settings-manager.tsx` | Ajustes del asistente · `UpdateAssistantSettingsDto` | modelo 120, clave 500 |
| `estimations/components/ai-settings-manager.tsx` | Ajustes de IA · DTO de `estimations.dto.ts` | modelo 120, URL base 300, clave 400 |
| `calendarIntegrations/components/calendar-migration-panel.tsx` | Conectar iCloud · `ConnectIcloudDto` | Sin máximos. Usuario email, contraseña de app `@MinLength(8)` |
| `tv/components/display-screens-manager.tsx` | Pantallas TV · DTO dentro de `display-screens.controller.ts` | nombre 80 |
| `planning/components/bays-manager.tsx` | Elevadores · `capacity.dto.ts` | nombre 60 (el front ya lo pone) |
| `maintenance/components/force-delete-work-order-dialog.tsx` | Forzar borrado · `ForceDeleteWorkOrderDto` | Solo un booleano. La palabra de confirmación se valida solo en el cliente |
| `workflow/components/workflow-columns-dialog.tsx` *(sin `<form>`)* | Columnas · `UpdateWorkOrderColumnDto` | nombre 80 |
| `workflow/components/card-customize-dialog.tsx` *(sin `<form>`)* | Preferencias de tarjeta · `UpdateWorkOrderCardPrefsDto` | 80 por elemento. Solo casillas: decidir si entra en el patrón |
| `calendarIntegrations/components/import-review-dialog.tsx` *(sin `<form>`)* | Aplicar importación ICS · `calendar-import.dto.ts` | título 200, notas 4000. Es una selección por casillas: decidir si entra |

### Cierre de la migración (T-0061)

- **Lote 1** (T-0059): 20 formularios y `@MaxLength` en 16 DTO. **Lote 2** (T-0060): 23 formularios, ajuste de stock unificado y `@MaxLength` en 38 DTO. **Lote 3** (T-0061): 14 formularios (15 menos la excepción), `@MaxLength` en datos de empresa, pie de factura, iCloud, email y contraseña de usuario (128) y DTO de pantallas TV en `dto/`.
- Barrido final: ningún `hasAttemptedSubmit`, ningún `<form>` de `src/features` fuera de `Form` y ningún `error.message` en crudo (todo con `getErrorMessage`, D-388).
- **Excepción** (D-385): `calendarIntegrations/components/import-review-dialog.tsx`, revisión de importación ICS. Es una selección por casillas de hasta 3000 filas sin envío con validación; usa `getErrorMessage` y `maxLength` en la matrícula.
- Fuera del patrón por no ser formularios con envío: el selector de fechas del panel de iCloud y los editores de pulgadas de las pantallas TV (validación propia).

### Casos especiales detectados

- **Contraseña de usuario sin máximo**: `CreateTenantUserDto.password` solo tiene `@MinLength(8)`, pero `LoginDto` y `RegisterDto` limitan a 128. Se puede crear un usuario con una contraseña que luego no pasa la validación del login. En T-0061 conviene añadir `@MaxLength(128)` y el mismo límite en el esquema.
- **Ajuste de stock repetido tres veces** (`adjust-stock-form.tsx` y los modales de `inventory-catalog-section.tsx` y de `inventory-item-detail-page.tsx`), con el mismo DTO y lógica copiada. Los dos modales enseñan `error.message` en crudo. En T-0060, unificarlos en un solo formulario migrado.
- **Formularios sin DTO de texto o sin envío al backend**: `reserve-time-dialog.tsx` (solo cliente), `invoice-work-order-dialog.tsx` (sin body), `force-delete-work-order-dialog.tsx` (la confirmación no viaja), `apply-inspection-template-dialog.tsx` (el `<form>` no envía). Ganan poco con zod: basta con el banner nuevo y, si acaso, `FormField` para el estado de error.
- **Muchos DTO sin `@MaxLength`**: compras, materiales, proveedores, vehículos, servicios, plantillas, inspecciones, inventario, fichajes y datos de empresa. Cada lote tendrá que añadir los límites en el backend (ADR 0009 § 9). El lote 2 es el que más trabajo de backend lleva.
