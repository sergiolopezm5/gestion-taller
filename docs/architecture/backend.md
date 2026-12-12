# Backend · arquitectura y convenciones

NestJS 10 · Prisma 5 · PostgreSQL · passport-jwt · class-validator · @nestjs/schedule · pdfkit. Node 20 (`.nvmrc`), pnpm 10. Endpoints: `_generated/api-endpoints.md`. Modelos: `_generated/data-model.md`. Seguridad: `security.md` (**obligatorio** si tocas servicios).

## Módulo estándar

```
src/<dominio>/
  <dominio>.module.ts       registra controller + service; importa PrismaModule (global)
  <dominio>.controller.ts   solo HTTP: guards, @Roles, DTO, @TenantId → servicio. Sin lógica.
  <dominio>.service.ts      lógica + Prisma. Primer parámetro siempre tenantId.
  dto/                      class-validator; Create*/Update* (Update = PartialType)
  lib/                      lógica pura testeable (cálculos, parsers) — sin Prisma
  *.spec.ts                 junto al fichero que prueban
```

Plantilla de controlador:

```ts
@Controller('recurso')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class RecursoController {
  @Post() @Roles('ADMIN')
  create(@TenantId() tenantId: string, @Body(createValidationPipe()) dto: CreateRecursoDto) {
    return this.service.create(tenantId, dto);
  }
}
```

## Reglas

- **Tenant**: ver invariantes en `security.md`. Patrón: `findFirst({ where: { id, tenantId } })` → 404 si no existe → `update({ where: { id } })`.
- **Roles**: `SUPERADMIN ADMIN RECEPTIONIST ADMINISTRATION MECHANIC`; SUPERADMIN implica ADMIN. Listas compartidas tipo `READ_ROLES`/`PLANNER_ROLES` se declaran como `const X: Role[]` (el generador las expande).
- **Validación** (T-0058, ADR 0009, D-373): siempre `createValidationPipe()` (`common/pipes/validation.pipe.ts`), nunca `new ValidationPipe(...)`. Mismas opciones (`transform`, `whitelist`) y un 400 con `message: string[]` (los textos de class-validator, por compatibilidad) más `errors: [{ field: 'slots.0.label', constraint: 'maxLength', message: 'Máximo 200 caracteres' }]`: ruta con puntos y mensaje en español, corto y sin nombre de campo, que el front pinta bajo el campo. Un `message` propio del decorador solo se usa si no nombra la propiedad. Todo `@MaxLength` del DTO tiene su gemelo en el esquema zod del formulario. Hoy es por controller; T-0047 lo hará global.
- **Errores**: excepciones HTTP de Nest (`NotFoundException`, `BadRequestException`, `ConflictException`, `ForbiddenException`) con mensaje en **español** legible por el usuario. Nunca `throw new Error`.
- **Transacciones**: `prisma.$transaction(async (tx) => …)` para todo flujo multi-tabla (stock, documentos, numeración). Toda la cadena recibe `tx`.
- **Decimales**: `Decimal` de Prisma; conversión con `common/utils/decimal.util.ts` (no redefinir `toDecimal`). Importes viajan como `string` en JSON.
- **Fechas/zona**: `common/time/zoned-time.ts` (zona del tenant en `TenantSettings.timeZone`).
- **OT abierta** (destino de fichajes, mano de obra y material del asistente): `invoicedAt` nulo y `status` distinto de `CANCELLED`; `DONE` y `DELIVERED` se admiten con aviso. Definida una sola vez en `work-orders/lib/work-order-status.ts` (`OPEN_WORK_ORDER_WHERE`, `isOpenWorkOrder`, `openWorkOrderWarning`); el bloqueo real de edición sigue siendo `invoicedAt` (`assertWorkOrderEditable`). Tablero, jornada, organizador y dashboard usan sus propios filtros de vista, que no son este criterio.
- **OT facturada** (`invoicedAt` no nulo): bloqueo total (T-0051, D-327 a D-331). Queda bloqueado: inspecciones (9 métodos), `stopEntry`, estantería (`release`, `updateAssignment`, `addPickupNote`), vinculación de solicitudes de compra (`assertWorkOrderLinkable` en create y update, solo si el `workOrderId` es nuevo o cambia), `startSlot` y `autoPlace` (`assertWorkOrderPlannable`). Vías de limpieza permitidas: `autoStopRunning` y pausar, terminar, quitar o desplanificar visitas.
- `invoice()` hace todo en una sola transacción: cierra fichajes abiertos, recalcula, libera estantería, cierra visitas (`work-slots/close-work-order-slots.ts`), asigna el número y marca `invoicedAt` con `updateMany` y `invoicedAt: null`. Si no actualiza exactamente una fila, 409 y se deshace todo, incluido el número.
- **Numeración**: `DocumentSequence` vía el servicio de procurement, dentro de la transacción.
- **Subidas de ficheros**: `SafeFileInterceptor` (`common/http/safe-file-interceptor.ts`), nunca `FileInterceptor` directo. Traduce los errores de multer por `code` (400/413). Con multer ≥ 2.1, Nest 10 los traduce por texto y algunos acaban en 500 (D-299).
- **Dependencias**: overrides de seguridad en `apps/backend/pnpm-workspace.yaml` (D-299). Al subir a Nest 11 / express 5, quitarlos si `pnpm audit --prod` sigue limpio.
- **DTOs** en `dto/`, no inline en el controlador (admin y display-screens incumplen: deuda).
- **Código compartido entre dominios**: `ensureMaterial/ensureSupplier/ensureInventoryItem` están duplicados en inventory, goods-receipts, supplier-invoices y purchase-requests → extraer a `procurement/` al tocarlos.
- **Cita de día sin hora** (ADR 0007): visita `PLANNED` con `startAt` nulo y `scheduledDate` (`@db.Date`); nunca entra en `ctx.slots` de capacidad; usar `slotTiming`/`appointmentTiming` (`work-slots/slot-timing.ts`) en vez de deducir del `startAt`.

## Prisma

- Cambiar `schema.prisma` → `pnpm exec prisma migrate dev --name <snake_case>` → `pnpm exec prisma generate` → regenerar docs.
- Modelo nuevo de negocio: `tenantId String` + relación `Tenant` + `@@index([tenantId])`; únicos compuestos con `tenantId` (`@@unique([tenantId, x])`).
- Migraciones **aditivas**; borrar/renombrar columnas en dos pasos (deploy compatible). Producción aplica `migrate deploy` en el arranque (`scripts/production/deploy.sh`): probar sobre copia con datos.
- Modelos legacy `WorkshopBoardDay`, `StagingSlot`, `WorkOrderStagingAssignment`: en uso por shelves/workflow/shop-day; no borrar sin plan.

## Asistente de voz (`assistant/` + `ai/`)

- `ai/`: cliente de IA del taller (LLM; voz a texto Groq, OpenAI o Gemini). `fetchWithTimeout` no sigue redirecciones (SEC-34).
- `ai/lib/http.ts` · `requestAi()`: único punto HTTP de los 4 proveedores (gemini, openai-compatible, openai-whisper, gemini-stt). Sin redirecciones (SEC-34).
- Errores (`AiErrorKind`): 5xx y estado no clasificado → `UNAVAILABLE`; `BAD_RESPONSE` solo para 2xx ilegible. Resto: AUTH, QUOTA, TIMEOUT, NETWORK, CONFIG, UNSUPPORTED_AUDIO, TOO_LARGE, EMPTY.
- Reintento: máx. 4 intentos (`AI_RETRY_MAX_ATTEMPTS`), esperas 500/1000/2000 ms ±20%, presupuesto total 30 s (`AI_RETRY_BUDGET_MS`); cada intento usa min(timeout, restante) y no arranca con <3 s (`MIN_ATTEMPT_MS`). Reintenta UNAVAILABLE, NETWORK, BAD_RESPONSE y TIMEOUT si queda presupuesto; QUOTA una vez y solo con Retry-After ≤2 s (`MAX_QUOTA_RETRY_AFTER_MS`). Nunca AUTH, CONFIG, UNSUPPORTED_AUDIO, TOO_LARGE ni EMPTY.
- «Probar» (Ajustes IA y voz a texto): 1 intento. Estimación del asistente: presupuesto 12 s (`ESTIMATE_AI_BUDGET_MS`) vía `EstimationsService.estimate(…, { aiBudgetMs })`.
- Log de fallo final: un `warn` con etiqueta, tipo, estado HTTP e intentos; nunca texto, audio ni claves (D-126).
- Trabajo sin estimación: `DEFAULT_JOB_MINUTES` = 60 (`assistant/lib/assistant-limits.ts`), origen `DEFAULT`, guardado como `MANUAL`.
- El LLM no ve ids ni datos personales: se tokenizan (`[NOMBRE_n]`, `[MATRICULA_n]`…) y se reinyectan en local.
- Roles por acción: `assistant/lib/action-policy.ts` (matriz de `assistant-role-matrix.spec.ts`).
- Flujo: borrador (texto o audio transcrito; el audio no se guarda) → confirmar (aplica con los permisos del usuario) → aprobación de ADMIN para MO y material de quien no es ADMIN.
- Ids del cliente verificados contra el tenant; ajeno o inexistente → 404 sin revelar existencia.
- Limitadores: borradores 10/min y 200/día por usuario, 1.000/día por taller; `lookup/*` 60/min por usuario (429 con `Retry-After`).
- Borradores caducan a los 30 días (`assistant-cleanup.service.ts`); autor y aprobador se conservan solo ese plazo.
- Datos extraídos (`entities`, T-0027a; D-225 a D-230): cada acción del borrador trae `entities`, calculado en el servidor en cada lectura a partir de `spans` internos. Contrato: `{ id: '<clave>.<slot>', kind, field: campo del PATCH o null, start, end: number o null, source: SAID|INFERRED, label: string o null, status: OK|DOUBT|WARNING, edited }`. Orden: SAID por posición, INFERRED al final; sin solapes; máx. 20. Sin `spans` guardados → `[]`.
- `kind`: PLATE, WORK_ORDER, JOB, DURATION, RATE, NOTE, MATERIAL, QUANTITY, PERSON, PHONE, DAY, TIME, MECHANIC, APPOINTMENT, STATUS.
- `spans` y `patched` son internos: no salen en la API; el PATCH no admite `entities`, `spans` ni `patched`.
- Dónde: `assistant/lib/assistant-entities.ts` (`locateSpans`, `buildEntities`, `classifyWarning`); `text-fold.ts` (plegado con mapa de índices, `findFolded`); `spoken-amount.ts` y `spoken-status.ts`; localizadores `locatePlates`, `locatePhones`, `locateEmails`, `locateDays`, `locateTimes` en `spoken-*.ts`.
- `quote` del LLM (`jobs[].quote`, `quotes`): opcional, validado (≤120, sin marcadores ni datos personales), nunca guardado; solo sirve para buscar en la frase (SEC-31, SEC-32).
- Riesgos y aceptaciones: `security.md` SEC-26 a SEC-35.

## Avisos push (`push/`, T-0037)

- `web-push` (versión fijada) con VAPID por entorno (`WEB_PUSH_*`, las tres o ninguna; sin ellas todo queda inerte). Cliente inyectado con `WEB_PUSH_CLIENT`; sin `proxy` ni opciones de TLS (un test recorre `src/` buscando el bypass).
- Los servicios de negocio llaman a `PushService.enqueue({ tenantId, kind, recipientUserIds, target?, count? })`: no envía; guarda el evento en el contexto de la petición (`AsyncLocalStorage`, abierto por `PushFlushInterceptor`, global vía `APP_INTERCEPTOR`). Si el controlador resuelve, `flush()` quita al actor, descarta eventos de otro tenant, agrupa por (destinatario, `kind`), filtra por rol actual y preferencias y pasa a una cola en memoria (concurrencia 4). Si lanza, se descarta. Sin contexto (cron) va directo a la cola.
- `mark()` / `discardSince(mark)`: para quien captura el error de una transacción y sigue (`applyOne`); descarta lo encolado dentro de lo deshecho.
- `enqueueBatch(tenantId, events)`: para el cron (sin petición). Despacha el lote junto, así que N eventos del mismo destinatario salen como un solo aviso agrupado. `PushStatusAlertService` (`*/5 * * * *`) lo usa para el aviso por tiempo en estado: con el taller cerrado no hace nada ni registra cruces. Los servicios que lo inyectan (`assistant-drafts`, `work-slots`, `shop-day`, `work-order-services`) lo declaran `@Optional()` para no romper los tests que los construyen a mano.
- Textos y `url` de plantilla fija por `kind` en `push/lib/push-kinds.ts`; UUID y fecha validados. Logs solo con `kind`, `endpointHost` y `statusCode`.
- Única búsqueda **por diseño** sin `tenantId`: el upsert por `endpoint` (D-270, SEC-40). El upsert de preferencias busca por `userId_kind` (único de `(userId, kind)`): solo es seguro porque antes se comprueba que el `userId` del JWT es del tenant; no lo reutilices con un `userId` que no venga del JWT. Mantenimiento sin tenant: `push-cleanup.service.ts` (03:30) y el primer paso de `PushStatusAlertService` (columnas con alerta de todos los talleres; después, todo por tenant).
- El `endpoint` se guarda y se envía solo en **forma canónica** (`normalizePushEndpoint`): `web-push` conecta con `url.parse()` y la lista blanca usa WHATWG `URL`; en la forma canónica los dos leen el mismo host (SEC-38). La cola tiene tope (`PUSH_QUEUE_MAX`, 5.000) y una petición que falla no envía nada, ni siquiera eventos tardíos.
- Claves: `pnpm push:vapid-keys`. Despliegue: `deployment-vps.md` §3.

## Deuda conocida

Servicios >1000 líneas: capacity 1320, dashboard 1227, work-slots 1167, supplier-invoices 1088, work-orders 1047, work-order-parts 1025, goods-receipts 1014 → extraer `lib/` puro al tocarlos. Muertos: `src/schedule/` (deprecated), `src/me.controller.ts` (duplicado, no registrado), `auth/tenant.guard.ts` (no usado), `customers/Untitled`. Dependencia `tsdav` sin uso. `pnpm lint` lleva `--fix` y reformatea todo el backend; para comprobar sin reescribir: `pnpm exec eslint --no-fix <rutas>`.

## Comandos (`apps/backend`)

`pnpm start:dev` (3000) · `pnpm build` · `pnpm lint` · `pnpm test` · `pnpm exec prisma migrate dev|deploy|generate|studio` · seed: `admin@taller.com/admin123` (solo local).
