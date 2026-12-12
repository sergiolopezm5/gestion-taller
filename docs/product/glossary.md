# Glosario (negocio ↔ código)

| Negocio (UI) | Código | Nota |
|---|---|---|
| Taller | `Tenant` | Unidad de aislamiento |
| OT (orden de trabajo) | `WorkOrder` | `internalNumber` único por tenant |
| OT abierta | `OPEN_WORK_ORDER_WHERE` | No facturada y no anulada; terminada o entregada, con aviso (`architecture/backend.md`) |
| Trabajos (pestaña de la OT) | `WorkTab` (`workOrderServices`) | Fichajes, inspecciones, material, M.O. y nota de la OT, en ese orden (la inspección baja tras la M.O. si no hay ninguna). Con 1 servicio, una tarjeta no plegable y sin estado; con 2 o más, tarjetas plegables con estado y «General de la OT». Totales de la OT en la barra superior (T-0055) |
| Servicio | `WorkOrderService` | Desde `ServiceTemplate` o libre. Solo se ven como tarjetas con 2 o más servicios |
| Servicio principal | `WorkOrderService.isDefault` | Uno por OT (índice único parcial); nombre opcional (`''`). Destino por defecto de M.O., material y fichajes; no se borra. Si está vacío, una plantilla o un servicio nuevo lo rellenan (D-312). Con un solo servicio su nombre es el «Título del trabajo (opcional)»; con varios servicios va primero y, sin nombre, se muestra «Servicio principal» |
| General de la OT | `serviceId = null` en `WorkOrderServiceLabor` / `WorkOrderPart` | Solo con 2 o más servicios: líneas sin servicio. Sus fichajes van al principal, ligados a la M.O. (D-337). Con 1 servicio no existe: todo va al principal. Sale al final de la pestaña Trabajo, sin fichaje ni estado; las líneas llegan con «Mover a…» o al borrar un servicio |
| Mano de obra | `WorkOrderServiceLabor` | Asignada a mecánico; nace como «Mano de obra» (D-344), editable; es tiempo apuntado y necesita tiempo (D-345) |
| Visita / hueco planificado | `WorkSlot` | Tiempo de un trabajo en el calendario |
| Elevador / foso | `Bay` (`BayType`) | Recurso de capacidad |
| Cita | `Appointment` + `AppointmentJob` | La recepción la convierte en OT |
| Cita de día sin hora | `Appointment`/`WorkSlot` con `scheduledDate` y `timing = DAY_ONLY` | Día fijo, sin hora: cuenta en la carga del día y sale en la franja «Día» del calendario. No es «sin organizar» (backlog, sin día). ADR 0007 |
| Visita sin organizar (backlog) | `WorkSlot` `UNSCHEDULED`, `timing = UNSCHEDULED` | Sin día ni hora; panel «Por organizar» |
| Evento de agenda | `AgendaEvent` | Ausencias, cursos, cierres… |
| Fichaje | `TimeEntry` | Sobre OT/servicio/MO/slot; siempre en un servicio (el principal si no se indica) |
| Pieza de la OT | `WorkOrderPart` | Puede ser placeholder (sin material) |
| Material / neumático | `Material`, `InventoryItem` (`InventoryItemType`) | Stock en `InventoryMovement` |
| Solicitud de compra | `PurchaseRequest` | → pedido |
| Pedido | `PurchaseOrder` | → albarán |
| Albarán | `GoodsReceipt` | Entrada de stock |
| Factura de proveedor | `SupplierInvoice` | Conciliación con albaranes |
| Devolución / rectificativa proveedor | `SupplierReturn` / `SupplierRectificationInvoice` | |
| Estantería | `StagingSlot` (+ `WorkOrderStagingAssignment`) | Nombre legacy "staging" |
| Inspección / checklist | `InspectionTemplate*`, `WorkOrderInspection*` | |
| Consentimiento / firma | `WorkOrderConsent` | Imagen dataURL |
| Pantalla TV | `DisplayScreen` | Pública por token |
| Vista Hoy / organizador | módulo `shop-day` | Reemplaza "Taller hoy" (legacy) |
| Numeración de documentos | `DocumentSequence` | Por tenant y tipo |
| Columna del workflow | `WorkOrderColumn` | Mapea a `WorkOrderStatus` |
| Alerta por tiempo en estado | `WorkOrderColumn.alertAfterMinutes` + `statusAlert` de la tarjeta (`work-orders/lib/status-alert.ts`) | Salta al **superar** el límite contando desde `statusChangedAt` (se reinicia en cada entrada al estado, no se pausa). Nunca en estados finales ni facturadas. D-218..D-220 |
| Usuario principal del taller | `User` con `Role.SUPERADMIN` | Se crea con el tenant; limitado a él |
| Plataforma | `apps/platform-*` (planificado) | Panel del proveedor, aparte de la app (ADR 0003) |
| Instancia | — | Una instalación de la app: el SaaS (muchos tenants) o una dedicada |

## Términos del proceso de trabajo

| Término | Qué es |
|---|---|
| Tarea `T-NNNN` | Unidad de trabajo, una conversación y una rama (`docs/work/INDEX.md`) |
| Épica `E-NN` | Grupo ordenado de tareas relacionadas (`docs/templates/epica.md`) |
| Decisión `D-NNN` | Línea del registro de decisiones (`docs/decisions/LOG.md`) |
| ADR `NNNN` | Decisión de arquitectura documentada (`docs/decisions/`) |
