# T-0060 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-12 · iteración 1 · Opus 5.5 (orquestador)

**Resultado:** hecho — 23 formularios de compras, facturas, inventario, materiales, proveedores y plantillas en RHF + zod; `@MaxLength` en 38 DTO; ajuste de stock único; security APTO (SEC-04 sigue abierto, T-0045). Sin commit ni merge (lo hace el usuario).

**Plan aprobado:** límites en `model/limits.ts` (orquestador) → backend (DTO + `lote-2-limits.spec.ts`) en paralelo con front A1 (compras), A2 (facturas), B (inventario, materiales, proveedores) y C (plantillas) → qa → security → verificación + Docker. Plan: `/Users/sergio/.claude/plans/t-0060-linked-key-of-626404ca-381e-434c-9b94-ca13d2c9a711.md`.

**Decisiones**
- D-382 · Límites (usuario: 200 en toda la cadena): nombres de línea, material, proveedor y contacto, plantillas, títulos de inspección 200; notas y descripciones 2000; referencias, números de documento, SKU, EAN, ref. fabricante, unidad, marca, ubicación, categorías 60; proveedor como el cliente (NIF 20, tel. 50, email 254, web 300, dirección 300, ciudad 100, CP 20, país 60); `tireSpeedIndex` 10; `q` 200. Cadena: material ≤ material de OT; línea ≤ material; solicitud ≤ pedido. BD locales vacías: no se pudo medir con datos reales.
- D-383 · Plantillas (usuario): fila con su `useForm`, guardar al salir solo si cambió y es válido (inspección ya no guarda por tecla).
- D-384 · Ajuste de stock único en `adjust-stock-form.tsx` (antes sin usar): total nuevo → delta; actual `onHand ?? quantity`; decimal ≥ 0; delta ≠ 0; invalida `inventory` + `inventoryLowStock`.
- Arreglos con test: duplicar plantilla recorta a 200 con «(copia)»; `UpdateSupplierRectificationInvoiceDto` totales con `@Matches` decimal.

**Contrato front ↔ back** (orquestador): `purchaseOrders/model/limits.ts` (`PURCHASING_LIMITS`), `suppliers/…` (`SUPPLIER_LIMITS`), `materials/…` (`MATERIAL_LIMITS`), `inventory/…` (`INVENTORY_LIMITS`), `shelves/…` (`SHELF_LIMITS`), `serviceTemplates/…` (`SERVICE_TEMPLATE_LIMITS`), `inspectionTemplates/…` (`INSPECTION_TEMPLATE_LIMITS`).

**Progreso por fichero** (los agentes marcan lo hecho)
- front A1: material-lookup-input.tsx ✅ (props opcionales id, maxLength, aria-invalid, aria-describedby)
- backend: @MaxLength en 38 DTO del lote 2, duplicado «(copia)» recortado a 200, Matches decimal en UpdateSupplierRectificationInvoiceDto, lote-2-limits.spec.ts (487 tests ok) ✅
- front A2: supplierInvoices (editor partido en header/receipts/totals/lines + model/supplier-invoice-form-schema.ts, reorder.ts) y link-receipts-dialog (+ model/link-receipts-form-schema.ts) ✅ (totales manuales decimalString; submit ya no se deshabilita por campos, error en su campo; applyStock con Switch)
- front C: service-template-editor-dialog + labors/parts editors + labor-row/part-row (nuevos) + model/service-template-form-schema + shared/forms/{use-dirty-rows,use-inline-row-form} ✅ (D-383; isDirty = base sucia o fila/borrador con cambios sin guardar; banner con getErrorMessage/applyServerErrors; sin tests aún)
- front A2: supplierRectificationInvoices editor ✅ (+ model/supplier-rectification-form-schema.ts; líneas con useFieldArray: nombre obligatorio, cantidad y coste decimales; tipo ahora «Parcial/Total»)
- front A1: purchase-request-editor-dialog.tsx ✅ (partido en schema + lines-table/mobile/drawer; sin nuevos tests; falta lint final)
- front C: save-service-as-template-dialog ✅ (RHF, nombre obligatorio + contadores, reset al cerrar) · apply-service-template-dialog ✅ (esquema mínimo templateId, búsqueda fuera, error al banner)
- front A1: supplier-purchase-requests-page.tsx ✅ (conversión extraída a purchaseRequests/components/convert-purchase-request-dialog.tsx; proveedor ahora obligatorio por línea)
- front A2: supplierReturns editor ✅ (+ model/supplier-return-form-schema.ts; WO ID/Vehicle ID crudos dentro del form). eslint limpio, pnpm build OK, vitest 813/813
- front B: inventory/components/adjust-stock-form.tsx + model/adjust-stock-form-schema.ts ✅ (D-384; catálogo y ficha lo usan, modales copiados borrados; delta redondeado a 3 decimales)
- front B: inventory/components/category-manager.tsx + category-name-form.tsx + model/category-form-schema.ts ✅ (renombrar con prompt: error por getErrorMessage)
- front B: inventory/components/supplier-product-panel.tsx + supplier-product-form.tsx + model/supplier-product-form-schema.ts ✅ (Switch para «preferido»; ui.ts createEmptySupplierProductForm/supplierProductToFormState sin uso)
- front B: shelves/components/shelves-manager.tsx + model/shelf-form-schema.ts ✅
- front B: suppliers/components/create-supplier-form.tsx + model/supplier-form-schema.ts + pages/suppliers-list-page.tsx ✅ (onSubmitDisabledChange eliminado, nuevo onDirtyChange)
- front B: materials create/edit/fields/type-fields + model/material-form-schema.ts + lib/material-form.ts ✅ (esquema único; key materialSkuPreview en query-keys; NumberFormField gana `description`)
- front A1: purchase-order-editor-dialog.tsx + purchase-order-lines-editor.tsx ✅ (editor controlado con errors/onFieldBlur; nuevo shared/forms/dirty-fields.ts, purchaseOrders/model/{line-fields,purchase-order-form-schema}.ts, components/line-cell.tsx)
- front C: inspection-template-editor-dialog (279 l.) + inspection-template-{row-form,section-row} + model/inspection-template-form-schema ✅ (D-383, ya no guarda por tecla; isDirty base o filas) · apply-inspection-template-dialog ✅ (patrón mínimo, banner sin duplicar, «Listo» activo y cierra). Pendiente de callers (no míos): inspections-tab.tsx:76 y service-inspections-section.tsx:176 pasan applyMutation.error?.message, mejor getErrorMessage
- front A1: goods-receipt-editor-dialog.tsx + goods-receipt-lines-editor.tsx ✅ (goodsReceipts/model/goods-receipt-form-schema.ts; prefill de apertura via reset, el elegido por el usuario via setValue dirty)
- front A1: RESUMEN ✅ eslint limpio, build OK, 813 tests OK. Nuevos: shared/forms/dirty-fields.ts (hasDirtyFields), purchaseOrders/model/{line-fields,purchase-order-form-schema}.ts, purchaseOrders/components/line-cell.tsx, goodsReceipts/model/goods-receipt-form-schema.ts, purchaseRequests/{model/{purchase-request,convert-request}-form-schema.ts, components/{lines-table,lines-mobile,line-drawer,convert-purchase-request-dialog}}. Sin usar ya en inventory/lib/ui.ts: createEmpty/…ToFormState de PurchaseOrder y GoodsReceipt (+ tipos PurchaseOrderFormState/GoodsReceiptFormState).
- orquestador: conversión de solicitud vuelve a admitir «Sin proveedor» (como en dev; el back lo admite); web del proveedor acepta dominio sin protocolo (@IsUrl); inspections-tab y service-inspections-section con getErrorMessage
- orquestador (tras security APTO): placeholderLabel valida también sin isPlaceholder:true (el @MaxLength se saltaba) y el update de la rectificativa conserva null en los totales (borrar), ambos con test en lote-2-limits.spec.ts; SEC-04 ampliado en security.md y en el prompt de T-0045 con rectificativas (supplierInvoiceLineId/supplierReturnLineId + include ajeno) y devoluciones
- qa compras/facturas: 9 ficheros de test nuevos (+3 de modelo/utilidades), 114 tests, sin bugs de producción; vitest completo 993/993; eslint sin --fix limpio. Hueco: importes «abc» en inputs type=number solo por esquema (jsdom sanea el valor).
- qa inventario/plantillas: 14 ficheros de test nuevos (~110 tests: ajuste de stock unificado desde form y 2 pantallas, categorías, producto de proveedor, estanterías, proveedor, material, plantillas de servicio/inspección, filas inline D-383, aplicar inspección). Arreglos: service-template-picker-card.tsx (Button type="button": «Añadir a la OT» enviaba el form y cerraba el diálogo ocultando el error) y service-template-parts-editor.tsx (nombre del placeholder seguía solo a la primera letra de la etiqueta). Suite completa 1020/1020.
- orquestador: `error.message` en crudo → `getErrorMessage` en 21 ficheros de las features del lote (listados, confirmar/conciliar, archivar/borrar, ajustes de inventario, inspecciones de la OT, borrado de categorías).

**Verificación (orquestador)**
- Backend: `pnpm build` ✅ · `pnpm test` 3668 ✅ / 22 fallan: las 21 de las 6 suites previas de dev (comprobado en un worktree de dev) + `cors.spec.ts`, que pasa solo (13/13) y no se toca: intermitente bajo carga.
- Frontend: `pnpm build` ✅ · Vitest 118 ficheros / 1020 ✅ · `pnpm lint` 2 errores previos fuera del alcance (settings-empresa, signature-pad; en dev eran 12).
- `node scripts/docs/generate.mjs --check` ✅ (frontend-map regenerado) · barrido sin `hasAttemptedSubmit` ni `error.message` en crudo en el alcance.
- Docker local recreado: pedido con línea de 201 → 400 `lines.0.nameSnapshot` «Máximo 200 caracteres»; factura `totalNet: "abc"` → `totalNet` «Formato no válido»; plantilla de inspección de 201 → `name`; proveedor con web «proveedor.es» → 201 (borrado después).
- Registros antiguos de producción más largos que los límites: no medidos (BD locales vacías); darán error en su campo al editarlos (D-376).

**Pendiente / riesgos**
- Registros de producción más largos que los límites nuevos: no medidos; error en su campo al editar (D-376, D-382).
- Sin prueba en navegador real ni a ancho móvil (solo jsdom y Docker con API).
- Bug previo, no tocado: en el update de pedido y solicitud, notas vacías se envían como `undefined` y no se pueden borrar.
- Rectificativa: no vacía `supplierInvoiceId` al cambiar de proveedor (lo valida el back).
- Sin test propio: `edit-material-form`, diálogo de plantilla de servicio completo y filas de M.O.
- SEC-04 sigue abierto para lanzar a clientes (T-0045).
