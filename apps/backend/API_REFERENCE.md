# Backend API Reference

Documentacion tecnica de la API backend de Gestion Taller.

## 1. Informacion general

- Base URL local: `http://localhost:3000`
- Base URL en red local: `http://<ip-del-pc>:3000`
- Base URL publica con reverse proxy: `http://<ip-publica>/api`
- Prefijo global de API: no existe actualmente
- Formato de autenticacion: `Authorization: Bearer <jwt>`
- Multi-tenant: `tenantId` se resuelve desde el JWT. Ningun endpoint recibe `tenantId` por path, query o body.
- Roles actuales: `ADMIN`, `MECHANIC`
- CORS habilitado para `localhost`, `127.0.0.1` y origenes HTTP/HTTPS con IP privada de LAN
- Override opcional via `CORS_ALLOWED_ORIGINS` con lista separada por comas

## 2. Convenciones transversales

### 2.1 Autenticacion y tenant

- En despliegue con proxy inverso, todos los paths publicos de esta referencia deben prefijarse con `/api`.
  - Ejemplo: `POST /auth/login` pasa a `POST http://<ip-publica>/api/auth/login`.

- Publicos:
  - `GET /`
  - `GET /health`
  - `POST /auth/login`
  - `POST /auth/register` solo con `ALLOW_PUBLIC_SIGNUP=true` (desarrollo); si no, 404
- Protegidos:
  - El resto de endpoints requieren JWT, salvo que el controlador indique lo contrario.
- Aislamiento tenant:
  - El backend aplica `TenantGuard` en los modulos multi-tenant.
  - El cliente nunca debe enviar `tenantId`.

### 2.2 Roles

- Endpoints con `RolesGuard` declaran acceso explicito por rol.
- Algunos endpoints protegidos usan `JwtAuthGuard + TenantGuard` sin `RolesGuard`.
  - En esos casos, cualquier usuario autenticado con tenant valido puede acceder.
  - Esto aplica actualmente en `customers`, `vehicles`, `work-orders` y `work-tasks`, salvo overrides puntuales.

### 2.3 Validacion

- Muchos endpoints aplican `ValidationPipe({ transform: true, whitelist: true })`.
- En esos endpoints:
  - Se eliminan campos no declarados en el DTO.
  - Algunos query/body convierten tipos numericos via `class-transformer`.
- Importante:
  - No existe `ValidationPipe` global en `main.ts`.
  - Los endpoints sin pipe local no hacen validacion DTO automatica.

### 2.4 Tipos de datos frecuentes

- IDs: `string`
- Fechas completas: `string` ISO o fecha string, segun DTO
- Fechas `YYYY-MM-DD`: usadas en agenda y consultas de calendario
- Horas `HH:MM`: usadas en settings y schedule
- Decimales monetarios/cantidades: se envian como `string`

## 3. Endpoints por dominio

## 3.1 Sistema y salud

### `GET /`

- Acceso: publico
- Params: ninguno
- Body: ninguno
- Descripcion: mensaje basico del servicio

### `GET /health`

- Acceso: publico
- Params: ninguno
- Body: ninguno
- Descripcion: healthcheck basico, devuelve estado `ok`

## 3.2 Auth

### `POST /auth/register`

- Acceso: desactivado (404) salvo con `ALLOW_PUBLIC_SIGNUP=true`, que solo se usa en desarrollo. En produccion los talleres se dan de alta con `pnpm tenant:create` (ver `docs/deployment-vps.md` §5.1).
- Body: `RegisterDto` (validado: 400 si es invalido)
- Campos:
  - `email`
  - `password` (min. 8)
  - `workshopName`
  - `displayName` (opcional)
- Crea el tenant y su usuario SUPERADMIN en una transaccion. Email duplicado → 409.

### `POST /auth/login`

- Acceso: publico
- Body: `LoginDto` (validado: 400 si es invalido)
- Campos:
  - `email`
  - `password`

## 3.3 Identidad y usuario actual

### `GET /me`

- Acceso: autenticado
- Roles efectivos en modulo activo: `ADMIN`, `MECHANIC`
- Params: ninguno
- Body: ninguno
- Observacion:
  - Existe tambien un `src/me.controller.ts` duplicado fuera del modulo. El controlador activo del modulo `MeModule` es `src/me/me.controller.ts`.

### `GET /users/assignable`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Params: ninguno
- Body: ninguno
- Descripcion: lista de usuarios asignables dentro del tenant

### `GET /users/me/work-order-card-prefs`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Params: ninguno
- Body: ninguno
- Descripcion: preferencias de tarjetas de orden de trabajo del usuario actual

### `PUT /users/me/work-order-card-prefs`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Body: `UpdateWorkOrderCardPrefsDto`

### `POST /users/me/work-order-card-prefs/reset`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Params: ninguno
- Body: ninguno

### `PUT /users/me/work-order-card-prefs/workflow-ui`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Body: `UpdateWorkflowUiPrefsDto`

### `POST /users/me/work-order-card-prefs/workflow-ui/reset`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Params: ninguno
- Body: ninguno

## 3.4 Clientes y vehiculos

### `GET /customers`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Params: ninguno
- Body: ninguno

### `POST /customers`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Body: objeto inline
- Campos:
  - `name` requerido
  - `phone` opcional
  - `email` opcional

### `GET /vehicles`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Query params:
  - `customerId?`
- Body: ninguno

### `POST /vehicles`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Body: `CreateVehicleDto`

## 3.5 Ordenes de trabajo

### `GET /work-orders`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Query params:
  - `status?` (`WorkOrderStatus`)
  - `search?`
- Body: ninguno

### `GET /work-orders/:id`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Path params:
  - `id`
- Body: ninguno

### `GET /work-orders/:id/procurement-summary`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Path params:
  - `id`
- Body: ninguno

### `POST /work-orders`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Body: `CreateWorkOrderDto`

### `PATCH /work-orders/:id`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Path params:
  - `id`
- Body: `UpdateWorkOrderDto`

### `PATCH /work-orders/:id/status`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Path params:
  - `id`
- Body: `UpdateWorkOrderStatusDto`

### `PATCH /work-orders/:id/tags`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`
- Body: `UpdateWorkOrderTagsDto`

## 3.6 Workflow de ordenes

### `GET /work-orders/workflow/columns`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Body: ninguno

### `POST /work-orders/workflow/columns`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateWorkOrderColumnDto`

### `PATCH /work-orders/workflow/columns/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateWorkOrderColumnDto`

### `DELETE /work-orders/workflow/columns/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: ninguno

### `GET /work-orders/workflow/board`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Query params:
  - `search?`
- Body: ninguno

### `POST /work-orders/workflow/move`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `MoveWorkOrderWorkflowDto`

## 3.7 Tareas de trabajo

### `GET /work-tasks`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Query params:
  - `workOrderId` requerido
- Body: ninguno

### `POST /work-tasks`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Body: `CreateWorkTaskDto`

### `PATCH /work-tasks/:id/status`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Path params:
  - `id`
- Body: `UpdateWorkTaskStatusDto`

### `PATCH /work-tasks/:id/start`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Path params:
  - `id`
- Body: ninguno
- Descripcion: inicia timer para el usuario autenticado

### `PATCH /work-tasks/:id/stop`

- Acceso: autenticado
- Roles: cualquier usuario autenticado del tenant
- Path params:
  - `id`
- Body: ninguno
- Descripcion: detiene timer para el usuario autenticado

## 3.8 Partes de orden de trabajo

Base: `/work-orders/:workOrderId/parts`

### `GET /work-orders/:workOrderId/parts`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`

### `POST /work-orders/:workOrderId/parts`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
- Body: `CreateWorkOrderPartDto`

### `PATCH /work-orders/:workOrderId/parts/reorder`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
- Body: `ReorderWorkOrderPartsDto`

### `PATCH /work-orders/:workOrderId/parts/:partId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `partId`
- Body: `UpdateWorkOrderPartDto`

### `DELETE /work-orders/:workOrderId/parts/:partId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `partId`
- Body: ninguno

## 3.9 Servicios de orden de trabajo

Base: `/work-orders/:workOrderId/services`

### `GET /work-orders/:workOrderId/services`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`

### `POST /work-orders/:workOrderId/services`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
- Body: `CreateWorkOrderServiceDto`

### `POST /work-orders/:workOrderId/services/from-template`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
- Body: `ApplyServiceTemplateDto`

### `PATCH /work-orders/:workOrderId/services/reorder`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
- Body: `ReorderWorkOrderServicesDto`

### `PATCH /work-orders/:workOrderId/services/:serviceId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `serviceId`
- Body: `UpdateWorkOrderServiceDto`

### `DELETE /work-orders/:workOrderId/services/:serviceId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `serviceId`
- Body: ninguno

### `POST /work-orders/:workOrderId/services/:serviceId/save-as-template`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `serviceId`
- Body: `SaveServiceAsTemplateDto`

### `GET /work-orders/:workOrderId/services/:serviceId/labors`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`
  - `serviceId`

### `POST /work-orders/:workOrderId/services/:serviceId/labors`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `serviceId`
- Body: `CreateWorkOrderServiceLaborDto`

### `PATCH /work-orders/:workOrderId/services/:serviceId/labors/reorder`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `serviceId`
- Body: `ReorderWorkOrderServiceLaborsDto`

### `PATCH /work-orders/:workOrderId/services/:serviceId/labors/:laborId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `serviceId`
  - `laborId`
- Body: `UpdateWorkOrderServiceLaborDto`

### `DELETE /work-orders/:workOrderId/services/:serviceId/labors/:laborId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `serviceId`
  - `laborId`
- Body: ninguno

## 3.10 Plantillas de servicios

Base: `/service-templates`

### `GET /service-templates`

- Acceso: autenticado
- Roles: `ADMIN`
- Query params:
  - `archived?` = `true | false | all`

### `POST /service-templates`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateServiceTemplateDto`

### `GET /service-templates/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `PATCH /service-templates/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateServiceTemplateDto`

### `POST /service-templates/:id/duplicate`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `POST /service-templates/:id/archive`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `POST /service-templates/:id/unarchive`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `DELETE /service-templates/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `POST /service-templates/:id/labors`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `CreateServiceTemplateLaborDto`

### `PATCH /service-templates/:id/labors/:laborId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
  - `laborId`
- Body: `UpdateServiceTemplateLaborDto`

### `DELETE /service-templates/:id/labors/:laborId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
  - `laborId`

### `POST /service-templates/:id/parts`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `CreateServiceTemplatePartDto`

### `PATCH /service-templates/:id/parts/:partId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
  - `partId`
- Body: `UpdateServiceTemplatePartDto`

### `DELETE /service-templates/:id/parts/:partId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
  - `partId`

## 3.11 Inspecciones

### Plantillas de inspeccion

#### `GET /inspection-templates`

- Acceso: autenticado
- Roles: `ADMIN`
- Query params:
  - `archived?` = `true | false | all`

#### `POST /inspection-templates`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateInspectionTemplateDto`

#### `GET /inspection-templates/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

#### `PATCH /inspection-templates/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateInspectionTemplateDto`

#### `POST /inspection-templates/:id/archive`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

#### `POST /inspection-templates/:id/unarchive`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

#### `DELETE /inspection-templates/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

#### `POST /inspection-templates/:id/sections`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `CreateInspectionTemplateSectionDto`

#### `PATCH /inspection-templates/:id/sections/:sectionId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
  - `sectionId`
- Body: `UpdateInspectionTemplateSectionDto`

#### `DELETE /inspection-templates/:id/sections/:sectionId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
  - `sectionId`

#### `POST /inspection-templates/:id/sections/reorder`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `ReorderEntitiesDto`

### Secciones e items de plantilla

#### `POST /inspection-template-sections/:sectionId/items`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `sectionId`
- Body: `CreateInspectionTemplateItemDto`

#### `POST /inspection-template-sections/:sectionId/items/reorder`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `sectionId`
- Body: `ReorderEntitiesDto`

#### `PATCH /inspection-template-items/:itemId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `itemId`
- Body: `UpdateInspectionTemplateItemDto`

#### `DELETE /inspection-template-items/:itemId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `itemId`

### Inspecciones sobre ordenes

Base: `/work-orders/:workOrderId/inspections`

#### `GET /work-orders/:workOrderId/inspections`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`

#### `POST /work-orders/:workOrderId/inspections/from-template`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
- Body: `ApplyInspectionTemplateDto`

#### `DELETE /work-orders/:workOrderId/inspections/:inspectionId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `workOrderId`
  - `inspectionId`

#### `PATCH /work-orders/:workOrderId/inspections/:inspectionId`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`
  - `inspectionId`
- Body: `UpdateWorkOrderInspectionDto`

#### `PATCH /work-orders/:workOrderId/inspections/:inspectionId/items/:itemId`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`
  - `inspectionId`
  - `itemId`
- Body: `UpdateWorkOrderInspectionItemDto`

#### `POST /work-orders/:workOrderId/inspections/:inspectionId/items/:itemId/reset`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`
  - `inspectionId`
  - `itemId`

#### `POST /work-orders/:workOrderId/inspections/:inspectionId/complete`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`
  - `inspectionId`

#### `POST /work-orders/:workOrderId/inspections/:inspectionId/uncomplete`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`
  - `inspectionId`

#### `GET /work-orders/:workOrderId/inspections/:inspectionId/summary`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `workOrderId`
  - `inspectionId`

## 3.12 Settings del tenant

### `GET /settings`

- Acceso: autenticado
- Roles: `ADMIN`
- Params: ninguno
- Body: ninguno

### `PUT /settings`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `UpdateTenantSettingsDto`

## 3.13 Agenda y citas

### Citas

#### `GET /appointments`

- Acceso: autenticado
- Roles: `ADMIN`
- Query params: `ListAppointmentsQueryDto`

#### `POST /appointments`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateAppointmentDto`

#### `PATCH /appointments/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateAppointmentDto`

#### `DELETE /appointments/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

#### `POST /appointments/:id/convert-to-work-order`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### Schedule

#### `GET /schedule/resources`

- Acceso: autenticado
- Roles: `ADMIN`
- Query params: `GetScheduleResourcesQueryDto`

#### `PUT /schedule/slots/bulk`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `BulkUpsertSlotsDto`

#### `GET /schedule/slots`

- Acceso: autenticado
- Roles: `ADMIN`
- Query params: `GetSlotsQueryDto`

#### `GET /schedule/availability`

- Acceso: autenticado
- Roles: `ADMIN`
- Query params: `GetAvailabilityQueryDto`

## 3.14 Proveedores

### `GET /suppliers`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Query params:
  - `active?`

### `POST /suppliers`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateSupplierDto`

### `PATCH /suppliers/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateSupplierDto`

### `DELETE /suppliers/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

## 3.15 Materiales

### `GET /materials`

- Acceso: autenticado
- Roles: `ADMIN`
- Query params:
  - `active?`

### `POST /materials`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateMaterialDto`

### `POST /materials/sku-preview`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `PreviewMaterialSkuDto`

### `PATCH /materials/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateMaterialDto`

### `DELETE /materials/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

## 3.16 Inventario

Base: `/inventory`

### Catalogo y busqueda

#### `GET /inventory`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

#### `GET /inventory/search`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Query params: `SearchInventoryDto`

#### `GET /inventory/pending-normalization`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

#### `GET /inventory/low-stock`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

### Ajustes y saldo inicial

#### `POST /inventory/:materialId/adjust`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `materialId`
- Body: `AdjustInventoryDto`

#### `POST /inventory/opening-balance`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateOpeningBalanceDto`

### Categorias y subcategorias

#### `GET /inventory/categories`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

#### `POST /inventory/categories`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateInventoryCategoryDto`

#### `PATCH /inventory/categories/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateInventoryCategoryDto`

#### `DELETE /inventory/categories/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

#### `GET /inventory/subcategories`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Query params:
  - `categoryId?`

#### `POST /inventory/subcategories`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateInventorySubcategoryDto`

#### `PATCH /inventory/subcategories/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateInventorySubcategoryDto`

#### `DELETE /inventory/subcategories/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### Configuracion de inventario

#### `GET /inventory/settings`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

#### `PUT /inventory/settings`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `UpdateTenantInventorySettingsDto`

#### `GET /inventory/categories/:id/settings`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

#### `PUT /inventory/categories/:id/settings`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateInventoryScopeSettingsDto`

#### `GET /inventory/subcategories/:id/settings`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

#### `PUT /inventory/subcategories/:id/settings`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateInventoryScopeSettingsDto`

### Proveedores de item de inventario

#### `GET /inventory/items/:id/suggested-sale-price`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`
- Query params:
  - `supplierId?`

#### `GET /inventory/items/:id/suppliers`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

#### `GET /inventory/items/:id/movements`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

#### `POST /inventory/items/:id/suppliers`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `CreateSupplierProductDto`

#### `PATCH /inventory/items/:id/suppliers/:supplierProductId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
  - `supplierProductId`
- Body: `UpdateSupplierProductDto`

#### `DELETE /inventory/items/:id/suppliers/:supplierProductId`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
  - `supplierProductId`

## 3.17 Solicitudes de compra

Base: `/purchase-requests`

### `GET /purchase-requests`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

### `GET /purchase-requests/:id`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

### `POST /purchase-requests`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Body: `CreatePurchaseRequestDto`

### `PATCH /purchase-requests/:id`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`
- Body: `UpdatePurchaseRequestDto`

### `DELETE /purchase-requests/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `POST /purchase-requests/:id/convert-to-purchase-order`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `ConvertPurchaseRequestDto`

## 3.18 Pedidos a proveedor

Base: `/purchase-orders`

### `GET /purchase-orders`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

### `GET /purchase-orders/:id`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

### `POST /purchase-orders`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreatePurchaseOrderDto`

### `PATCH /purchase-orders/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdatePurchaseOrderDto`

### `POST /purchase-orders/:id/confirm`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `DELETE /purchase-orders/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

## 3.19 Albaranes de recepcion

Base: `/goods-receipts`

### `GET /goods-receipts`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

### `GET /goods-receipts/:id`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

### `POST /goods-receipts`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateGoodsReceiptDto`

### `PATCH /goods-receipts/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateGoodsReceiptDto`

### `POST /goods-receipts/:id/confirm`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `DELETE /goods-receipts/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

## 3.20 Facturas de proveedor

Base: `/supplier-invoices`

### `GET /supplier-invoices`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

### `GET /supplier-invoices/:id`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

### `POST /supplier-invoices`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateSupplierInvoiceDto`

### `PATCH /supplier-invoices/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateSupplierInvoiceDto`

### `POST /supplier-invoices/:id/link-receipts`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `LinkSupplierInvoiceReceiptsDto`

### `POST /supplier-invoices/:id/reconcile`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `DELETE /supplier-invoices/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

## 3.21 Devoluciones a proveedor

Base: `/supplier-returns`

### `GET /supplier-returns`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

### `GET /supplier-returns/:id`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

### `POST /supplier-returns`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateSupplierReturnDto`

### `PATCH /supplier-returns/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateSupplierReturnDto`

### `POST /supplier-returns/:id/confirm`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

### `DELETE /supplier-returns/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

## 3.22 Facturas rectificativas de proveedor

Base: `/supplier-rectification-invoices`

### `GET /supplier-rectification-invoices`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`

### `GET /supplier-rectification-invoices/:id`

- Acceso: autenticado
- Roles: `ADMIN`, `MECHANIC`
- Path params:
  - `id`

### `POST /supplier-rectification-invoices`

- Acceso: autenticado
- Roles: `ADMIN`
- Body: `CreateSupplierRectificationInvoiceDto`

### `PATCH /supplier-rectification-invoices/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`
- Body: `UpdateSupplierRectificationInvoiceDto`

### `DELETE /supplier-rectification-invoices/:id`

- Acceso: autenticado
- Roles: `ADMIN`
- Path params:
  - `id`

## 4. DTOs y parametros de entrada

Este anexo resume los campos de entrada usados por query/body. Los tipos `enum` referencian enums del dominio o de Prisma.

## 4.1 Auth y basicos

- `RegisterDto`
  - `email: string`
  - `password: string` minimo 8
  - `workshopName: string`
- `LoginDto`
  - `email: string`
  - `password: string`
- `CreateVehicleDto`
  - `customerId: string`
  - `plate: string`
  - `brand?: string`
  - `model?: string`
  - `vin?: string`

## 4.2 Work orders y workflow

- `CreateWorkOrderDto`
  - `customerId: string`
  - `vehicleId: string`
  - `km?: number`
  - `fuelLevel?: number`
  - `notes?: string`
  - `consentGiven?: boolean`
- `UpdateWorkOrderDto`
  - `customerId?: string | null`
  - `vehicleId?: string | null`
  - `km?: number | null`
  - `fuelLevel?: number | null`
  - `notes?: string | null`
- `UpdateWorkOrderStatusDto`
  - `status: WorkOrderStatus`
- `UpdateWorkOrderTagsDto`
  - `action: WorkOrderTagAction`
  - `tag: string`
  - `colorKey?: WorkOrderTagColorKey`
- `CreateWorkOrderColumnDto`
  - `name: string`
  - `mappedStatus?: WorkOrderStatus`
  - `position?: number`
- `UpdateWorkOrderColumnDto`
  - `name?: string`
  - `isArchived?: boolean`
  - `mappedStatus?: WorkOrderStatus | null`
- `ListWorkflowBoardQueryDto`
  - `search?: string`
- `MoveWorkOrderWorkflowDto`
  - `workOrderId: string`
  - `toColumnId: string`
  - `fromColumnId?: string`

## 4.3 Work tasks

- `CreateWorkTaskDto`
  - `workOrderId: string`
  - `title: string`
  - `description?: string`
  - `type?: string`
  - `assignedUserId?: string`
- `UpdateWorkTaskStatusDto`
  - `status: WorkTaskStatus`

## 4.4 Settings, agenda y usuario

- `UpdateTenantSettingsDto`
  - `workdayStartTime: string` formato `HH:MM`
  - `workdayEndTime: string` formato `HH:MM`
  - `slotMinutes: number`
  - `agendaMode: AgendaMode`
  - `capacityMode: CapacityMode`
  - `defaultDailyCapacityMinutes?: number | null`
  - `trackInventory: boolean`
  - `allowNegativeStock: boolean`
- `UpdateWorkOrderCardPrefsDto`
  - `mode: WorkOrderCardMode`
  - `visibleFields: string[]`
  - `fieldOrder?: string[]`
- `UpdateWorkflowUiPrefsDto`
  - `workflowViewMode?: WorkflowViewMode`
  - `workflowListVisibleColumns?: string[]`
- `ListAppointmentsQueryDto`
  - `from: string` formato `YYYY-MM-DD`
  - `to: string` formato `YYYY-MM-DD`
- `CreateAppointmentDto`
  - `resourceId?: string`
  - `startAt: string`
  - `endAt: string`
  - `customerId?: string | null`
  - `vehicleId?: string | null`
  - `customerContactName?: string | null`
  - `customerContactPhone?: string | null`
  - `vehiclePlateText?: string | null`
  - `title: string`
  - `notes?: string`
  - `status?: AppointmentStatus`
- `UpdateAppointmentDto`
  - mismos campos que `CreateAppointmentDto`, todos opcionales
- `GetScheduleResourcesQueryDto`
  - `type?: ScheduleResourceType`
- `BulkUpsertSlotsDto`
  - `from: string` `YYYY-MM-DD`
  - `to: string` `YYYY-MM-DD`
  - `weekdays: number[]`
  - `startTime: string` `HH:MM`
  - `endTime: string` `HH:MM`
  - `slotMinutes: number`
  - `capacityPerSlotMinutes: number`
  - `resourceId?: string`
- `GetSlotsQueryDto`
  - `from: string` `YYYY-MM-DD`
  - `to: string` `YYYY-MM-DD`
  - `resourceId?: string`
- `GetAvailabilityQueryDto`
  - `date: string` `YYYY-MM-DD`
  - `minutes: number`
  - `preference?: 'AM' | 'PM' | 'ANY'`
  - `resourceId?: string`

## 4.5 Suppliers, materials e inventory

- `CreateSupplierDto`
  - `name: string`
  - `taxId: string`
  - `phone?: string`
  - `email?: string`
  - `address?: string`
  - `city?: string`
  - `postalCode?: string`
  - `country?: string`
  - `contactName?: string`
  - `website?: string`
  - `notes?: string`
- `UpdateSupplierDto`
  - mismos campos, todos opcionales
- `CreateMaterialDto`
  - Identificacion:
    - `sku?: string`
    - `ean?: string`
    - `manufacturerRef?: string`
    - `name: string`
    - `brand: string`
    - `unit: string`
  - Clasificacion:
    - `categoryId?: string | null`
    - `subcategoryId?: string | null`
    - `location?: string`
    - `description?: string`
    - `type?: MaterialTypeDto`
  - Pricing/stock override:
    - `salePriceBase?: string`
    - `marginOverridePercent?: string`
    - `taxOverridePercent?: string`
    - `discountOverridePercent?: string`
    - `discountOverrideAmount?: string`
    - `minStockOverride?: string`
  - Neumaticos:
    - `tireWidth?: number`
    - `tireProfile?: number`
    - `tireRim?: number`
    - `tireLoadIndex?: number`
    - `tireSpeedIndex?: string`
    - `tireSeason?: TireSeasonDto`
  - Otros:
    - `pendingNormalization?: boolean`
- `UpdateMaterialDto`
  - mismos campos, todos opcionales
- `PreviewMaterialSkuDto`
  - `type?: MaterialTypeDto`
  - `brand?: string`
  - `categoryId?: string | null`
  - `subcategoryId?: string | null`
  - `tireWidth?: number | null`
  - `tireProfile?: number | null`
  - `tireRim?: number | null`
- `SearchInventoryDto`
  - `q: string`
  - `limit?: number`
- `AdjustInventoryDto`
  - `delta: string`
  - `note?: string`
- `CreateInventoryCategoryDto`
  - `name: string`
  - `position?: number`
- `UpdateInventoryCategoryDto`
  - `name?: string`
  - `position?: number`
- `CreateInventorySubcategoryDto`
  - `categoryId: string`
  - `name: string`
  - `position?: number`
- `UpdateInventorySubcategoryDto`
  - `categoryId?: string`
  - `name?: string`
  - `position?: number`
- `UpdateTenantInventorySettingsDto`
  - `defaultTaxPercent?: string`
  - `defaultMarginPercent?: string`
  - `defaultDiscountPercent?: string`
  - `defaultMinStock?: string`
- `UpdateInventoryScopeSettingsDto`
  - `taxPercent?: string | null`
  - `marginPercent?: string | null`
  - `discountPercent?: string | null`
  - `minStock?: string | null`
- `CreateOpeningBalanceDto`
  - `lines: OpeningBalanceLineDto[]`
- `OpeningBalanceLineDto`
  - `materialId: string`
  - `quantity: string`
  - `unitCost?: string`
- `CreateSupplierProductDto`
  - `supplierId: string`
  - `supplierReference?: string`
  - `lastCost?: string`
  - `lastDiscountPercent?: string`
  - `preferred?: boolean`
- `UpdateSupplierProductDto`
  - `supplierReference?: string | null`
  - `lastCost?: string | null`
  - `lastDiscountPercent?: string | null`
  - `preferred?: boolean`

## 4.6 Service templates e inspections

- `ListServiceTemplatesQueryDto`
  - `archived?: 'true' | 'false' | 'all'`
- `CreateServiceTemplateDto`
  - `name: string`
  - `description?: string | null`
- `UpdateServiceTemplateDto`
  - `name?: string`
  - `description?: string | null`
- `CreateServiceTemplateLaborDto`
  - `name: string`
  - `description?: string | null`
  - `estimatedMinutes?: number | null`
  - `billedMinutes?: number | null`
  - `rateSnapshot?: string | null`
  - `discountAmount?: string | null`
- `UpdateServiceTemplateLaborDto`
  - mismos campos, todos opcionales
- `CreateServiceTemplatePartDto`
  - `isPlaceholder: boolean`
  - `inventoryItemId?: string | null`
  - `placeholderLabel?: string`
  - `placeholderCategory?: string | null`
  - `placeholderRequired?: boolean`
  - `nameSnapshot: string`
  - `referenceSnapshot?: string | null`
  - `quantity: string`
  - `unit?: string | null`
  - `unitPriceSnapshot?: string | null`
  - `discountAmount?: string | null`
- `UpdateServiceTemplatePartDto`
  - mismos campos, todos opcionales
- `ListInspectionTemplatesQueryDto`
  - `archived?: 'true' | 'false' | 'all'`
- `CreateInspectionTemplateDto`
  - `name: string`
  - `description?: string | null`
- `UpdateInspectionTemplateDto`
  - `name?: string`
  - `description?: string | null`
- `CreateInspectionTemplateSectionDto`
  - `title: string`
  - `description?: string | null`
  - `position?: number`
- `UpdateInspectionTemplateSectionDto`
  - mismos campos, todos opcionales
- `CreateInspectionTemplateItemDto`
  - `title: string`
  - `description?: string | null`
  - `position?: number`
- `UpdateInspectionTemplateItemDto`
  - mismos campos, todos opcionales
- `ReorderEntitiesDto`
  - `items: ReorderEntityPositionDto[]`
- `ReorderEntityPositionDto`
  - `id: string`
  - `position: number`
- `ApplyInspectionTemplateDto`
  - `templateId: string`
- `UpdateWorkOrderInspectionDto`
  - `note?: string | null`
  - `internalNote?: string | null`
- `UpdateWorkOrderInspectionItemDto`
  - `rating?: InspectionRating | null`
  - `note?: string | null`
  - `internalNote?: string | null`

## 4.7 Purchase requests, purchase orders y documentos de proveedor

- `CreatePurchaseRequestDto`
  - `workOrderId?: string`
  - `vehicleId?: string`
  - `notes?: string`
  - `status?: PurchaseRequestStatusDto`
  - `lines: CreatePurchaseRequestLineDto[]`
- `CreatePurchaseRequestLineDto`
  - `description: string`
  - `estimatedReference?: string`
  - `materialId?: string`
  - `workOrderId?: string`
  - `vehicleId?: string`
  - `quantity: string`
  - `notes?: string`
- `UpdatePurchaseRequestDto`
  - `workOrderId?: string | null`
  - `vehicleId?: string | null`
  - `notes?: string | null`
  - `status?: PurchaseRequestStatusDto`
  - `lines?: UpdatePurchaseRequestLineDto[]`
- `UpdatePurchaseRequestLineDto`
  - `id?: string`
  - `description?: string`
  - `estimatedReference?: string`
  - `materialId?: string`
  - `workOrderId?: string`
  - `vehicleId?: string`
  - `quantity?: string`
  - `notes?: string`
  - `status?: PurchaseRequestStatusDto`
- `ConvertPurchaseRequestDto`
  - `purchaseOrderId?: string`
  - `supplierId?: string`
  - `notes?: string`
  - `confirmPurchaseOrder?: boolean`
  - `lines: ConvertPurchaseRequestLineDto[]`
- `ConvertPurchaseRequestLineDto`
  - `purchaseRequestLineId: string`
  - `quantity: string`
  - `unitCost?: string`
  - `materialId?: string`
  - `supplierId?: string`
  - `supplierReferenceSnapshot?: string`
  - `oemReferenceSnapshot?: string`
  - `nameSnapshot?: string`
- `CreatePurchaseOrderDto`
  - Cabecera:
    - `supplierId?: string`
    - `workOrderId?: string`
    - `vehicleId?: string`
    - `internalNumber?: string`
    - `supplierOrderNumber?: string`
    - `status?: PurchaseOrderStatusDto`
    - `confirm?: boolean`
    - `notes?: string`
    - `orderedAt?: string`
  - `lines: PurchaseOrderLineInputDto[]`
- `PurchaseOrderLineInputDto`
  - `materialId?: string`
  - `purchaseRequestLineId?: string`
  - `workOrderId?: string`
  - `vehicleId?: string`
  - `quantity: string`
  - `unitCost?: string`
  - `supplierDiscountPercent?: string`
  - `supplierTaxPercent?: string`
  - `supplierReferenceSnapshot?: string`
  - `oemReferenceSnapshot?: string`
  - `estimatedReferenceSnapshot?: string`
  - `nameSnapshot: string`
- `UpdatePurchaseOrderDto`
  - `supplierId?: string | null`
  - `workOrderId?: string | null`
  - `vehicleId?: string | null`
  - `supplierOrderNumber?: string | null`
  - `status?: PurchaseOrderStatusDto`
  - `confirm?: boolean`
  - `notes?: string | null`
  - `orderedAt?: string`
  - `lines?: UpdatePurchaseOrderLineInputDto[]`
- `UpdatePurchaseOrderLineInputDto`
  - `id?: string`
  - `materialId?: string`
  - `purchaseRequestLineId?: string`
  - `workOrderId?: string`
  - `vehicleId?: string`
  - `quantity?: string`
  - `unitCost?: string`
  - `supplierDiscountPercent?: string`
  - `supplierTaxPercent?: string`
  - `supplierReferenceSnapshot?: string`
  - `oemReferenceSnapshot?: string`
  - `estimatedReferenceSnapshot?: string`
  - `nameSnapshot?: string`
- `CreateGoodsReceiptDto`
  - Cabecera:
    - `supplierId?: string`
    - `purchaseOrderId?: string`
    - `workOrderId?: string`
    - `vehicleId?: string`
    - `internalNumber?: string`
    - `supplierDeliveryNoteNumber?: string`
    - `receiptNumber?: string`
    - `notes?: string`
    - `confirm?: boolean`
    - `receivedAt: string`
  - `lines: CreateGoodsReceiptLineDto[]`
- `CreateGoodsReceiptLineDto`
  - `purchaseOrderLineId?: string`
  - `purchaseRequestLineId?: string`
  - `workOrderId?: string`
  - `vehicleId?: string`
  - `materialId?: string`
  - `materialName?: string`
  - `materialBrand?: string`
  - `materialUnit?: string`
  - `quantity: string`
  - `unitCost: string`
  - `supplierDiscountPercent?: string`
  - `supplierTaxPercent?: string`
  - `supplierReferenceSnapshot?: string`
  - `oemReferenceSnapshot?: string`
  - `nameSnapshot: string`
  - `isUnexpected?: boolean`
- `UpdateGoodsReceiptDto`
  - mismos campos de cabecera opcionales
  - `lines?: CreateGoodsReceiptLineDto[]`
- `CreateSupplierInvoiceDto`
  - Cabecera:
    - `supplierId: string`
    - `workOrderId?: string`
    - `internalNumber?: string`
    - `invoiceNumber?: string`
    - `invoiceDate: string`
    - `totalNet?: string`
    - `totalTax?: string`
    - `totalGross?: string`
    - `applyStock?: boolean`
    - `goodsReceiptIds?: string[]`
    - `notes?: string`
  - `lines?: CreateSupplierInvoiceLineDto[]`
- `CreateSupplierInvoiceLineDto`
  - `goodsReceiptLineId?: string`
  - `purchaseOrderLineId?: string`
  - `purchaseRequestLineId?: string`
  - `workOrderId?: string`
  - `vehicleId?: string`
  - `materialId?: string`
  - `materialName?: string`
  - `materialBrand?: string`
  - `materialUnit?: string`
  - `quantity: string`
  - `unitCost: string`
  - `supplierDiscountPercent?: string`
  - `supplierTaxPercent?: string`
  - `supplierReferenceSnapshot?: string`
  - `oemReferenceSnapshot?: string`
  - `nameSnapshot: string`
- `UpdateSupplierInvoiceDto`
  - mismos campos de cabecera opcionales
  - `lines?: CreateSupplierInvoiceLineDto[]`
- `LinkSupplierInvoiceReceiptsDto`
  - `goodsReceiptIds: string[]`
- `CreateSupplierReturnDto`
  - Cabecera:
    - `supplierId: string`
    - `workOrderId?: string`
    - `vehicleId?: string`
    - `internalNumber?: string`
    - `supplierReturnNumber?: string`
    - `notes?: string`
    - `confirm?: boolean`
  - `lines: CreateSupplierReturnLineDto[]`
- `CreateSupplierReturnLineDto`
  - `goodsReceiptLineId?: string`
  - `supplierInvoiceLineId?: string`
  - `workOrderId?: string`
  - `vehicleId?: string`
  - `materialId?: string`
  - `quantity: string`
  - `unitCost?: string`
  - `supplierReferenceSnapshot?: string`
  - `nameSnapshot: string`
- `UpdateSupplierReturnDto`
  - mismos campos de cabecera opcionales
  - `lines?: CreateSupplierReturnLineDto[]`
- `CreateSupplierRectificationInvoiceDto`
  - Cabecera:
    - `supplierId: string`
    - `supplierInvoiceId: string`
    - `supplierReturnId?: string`
    - `internalNumber?: string`
    - `supplierRectificationNumber?: string`
    - `type?: SupplierRectificationTypeDto`
    - `invoiceDate: string`
    - `totalNet?: string`
    - `totalTax?: string`
    - `totalGross?: string`
    - `notes?: string`
  - `lines?: CreateSupplierRectificationInvoiceLineDto[]`
- `CreateSupplierRectificationInvoiceLineDto`
  - `supplierInvoiceLineId?: string`
  - `supplierReturnLineId?: string`
  - `materialId?: string`
  - `quantity: string`
  - `unitCost?: string`
  - `supplierDiscountPercent?: string`
  - `supplierTaxPercent?: string`
  - `totalNet?: string`
  - `nameSnapshot: string`
- `UpdateSupplierRectificationInvoiceDto`
  - mismos campos de cabecera opcionales
  - `lines?: CreateSupplierRectificationInvoiceLineDto[]`

## 4.8 Partes y labores en ordenes de trabajo

- `CreateWorkOrderPartDto`
  - Relacion:
    - `serviceId?: string | null`
    - `laborId?: string | null`
    - `inventoryItemId?: string | null`
  - Placeholder:
    - `isPlaceholder?: boolean`
    - `placeholderLabel?: string`
    - `placeholderCategory?: string | null`
    - `placeholderRequired?: boolean`
  - Datos:
    - `position?: number`
    - `nameSnapshot?: string`
    - `referenceSnapshot?: string | null`
    - `unit?: string | null`
    - `quantity: string`
    - `unitPriceSnapshot?: string | null`
    - `supplierIdSnapshot?: string | null`
    - `costSnapshot?: string | null`
    - `supplierDiscountSnapshotPercent?: string | null`
    - `saleUnitPriceSnapshot?: string | null`
    - `saleDiscountPercent?: string | null`
    - `saleDiscountAmount?: string | null`
    - `discountAmount?: string | null`
    - `tags?: string[]`
    - `tagColors?: Record<string, string>`
    - `stockEffect?: WorkOrderPartStockEffect`
- `UpdateWorkOrderPartDto`
  - mismos campos editables, todos opcionales
- `ReorderWorkOrderPartsDto`
  - `serviceId?: string | null`
  - `orderedIds: string[]`
- `CreateWorkOrderServiceDto`
  - `name: string`
  - `description?: string`
  - `note?: string`
  - `tags?: string[]`
  - `position?: number`
- `UpdateWorkOrderServiceDto`
  - `name?: string`
  - `description?: string | null`
  - `note?: string | null`
  - `status?: WorkOrderServiceStatus`
  - `tags?: string[]`
  - `position?: number`
- `ApplyServiceTemplateDto`
  - `templateId: string`
- `ReorderWorkOrderServicesDto`
  - `orderedIds: string[]`
- `SaveServiceAsTemplateDto`
  - `name?: string`
  - `description?: string | null`
- `CreateWorkOrderServiceLaborDto`
  - `name: string`
  - `description?: string`
  - `mechanicId?: string | null`
  - `position?: number`
  - `status?: WorkOrderServiceLaborStatus`
  - `tags?: string[]`
  - `tagColors?: Record<string, string>`
  - `estimatedMinutes?: number | null`
  - `billedMinutes?: number | null`
  - `rateSnapshot?: string | null`
  - `discountAmount?: string | null`
  - `subtotalSnapshot?: string | null`
- `UpdateWorkOrderServiceLaborDto`
  - mismos campos, todos opcionales
- `ReorderWorkOrderServiceLaborsDto`
  - `orderedIds: string[]`

## 5. Notas tecnicas actuales

- No hay prefijo global tipo `/api`.
- No hay `ValidationPipe` global.
- Existen dos ficheros con controlador `me`:
  - `src/me.controller.ts`
  - `src/me/me.controller.ts`
- El modulo importado en `AppModule` es `MeModule`, por lo que la ruta documentada se basa en el controlador del modulo.
