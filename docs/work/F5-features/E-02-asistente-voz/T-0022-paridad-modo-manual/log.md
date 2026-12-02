# T-0022 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-02 · T-0022 · iteración 1 · opus-5.5/alto (modo plan; agentes backend ×2, frontend, qa, Explore ×3, docs-keeper)

**Resultado:** hecho — paridad del asistente con el modo manual en datos (no en permisos), con el bug de unidades corregido primero.

**Cambios**
- `apps/backend/prisma/migrations/20261202090000_tenant_default_labor_rate/` — migración aditiva: `TenantSettings.defaultLaborRate Decimal(12,2)?`. `PUT /settings` la admite; `GET /settings/labor-defaults` (A, M, R, AD; SA implícito).
- `apps/backend/src/assistant/lib/unit-conversion.ts` — conversión exacta en la misma magnitud (ml/cl/L, g/kg, mm/cm/m). Bloquea sin conversión, con más de 3 decimales, por debajo de 0,001 o por encima de 9.999. El applier envía la cantidad convertida y falla si la unidad del catálogo cambió desde el dictado.
- Mano de obra: `rateSnapshot`/`rateSource` (plantilla → taller → tecleada); `note` → descripción de la labor.
- Fichaje: notas tecleadas (el parser no las extrae).
- Crear OT: `serviceTemplateId` de cada trabajo vía `WorkOrdersService.create` (`options.serviceTemplateIds`, interno); sin matrícula ni contacto obligatorios (temporales), sin trabajos («Servicio» de 0 min), sin el bloqueo «Da de alta el vehículo primero».
- Material: duda de trabajo con «Sin trabajo concreto» (`serviceId:'none'`); con un único trabajo se elige solo.
- `apps/backend/src/work-orders/lib/work-order-status.ts` — criterio único de OT abierta (`OPEN_WORK_ORDER_WHERE`, `isOpenWorkOrder`, `openWorkOrderWarning`).
- Matrículas sin 4 dígitos por tramos + `platesEqual`. `GET /assistant/lookup/work-orders` (todos los roles del asistente) y `GET /assistant/lookup/vehicles` (R, A, SA); `{items:[{id,label}], total}`, `pageSize` ≤ 20.
- Labores al fichar: ADMIN y SA ven todas; MECHANIC solo las suyas. MO y material a trabajos en cualquier estado, con aviso.
- Frontend: `EntityPicker` con búsqueda en servidor opcional; `hooks/use-lookup.ts`; `components/vehicle-chooser.tsx`; tarjetas de material (unidad del catálogo, «Dijiste 500 ml → 0,5 L», duda de trabajo), MO (tarifa, origen, importe estimado, nota), fichaje (notas) y crear OT (buscador, matrícula y contacto temporales, «Cambiar vehículo», sin trabajos); `doubt-picker` con buscador de OT; Ajustes > Empresa con la tarifa (nativos convertidos a primitivas); `labor-editor-dialog` y `service-card` precargan la tarifa; borrado el enlace de D-138.
- Tests nuevos: `assistant-parity.spec.ts`, `assistant-parity-bc.spec.ts`, `lib/unit-conversion.spec.ts`, `work-orders/lib/work-order-status.open.spec.ts`; ajustes en specs de settings, work-orders y asistente. `testing/phrases.ts`: 36 → 41 frases (4 expectativas a `serviceId:MISSING`; «9999 ZZZ» pasa de BLOCKED a READY con aviso).

**Decisiones**
- Tarifa de MO en Ajustes > Empresa; prioridad plantilla → taller → tecleada — D-142
- OT abierta = sin facturar y no anulada; DONE y DELIVERED con aviso — D-143
- Conversión de unidades solo en la misma magnitud; bloqueo con motivo — D-144
- Contacto temporal de la OT se teclea; dictarlo llega con T-0023 — D-145
- Búsquedas en endpoints propios de solo lectura, acotados al tenant — D-146 (revisión en T-0020)
- Labores al fichar: ADMIN y SA todas, MECHANIC las suyas — D-147
- Plantilla por trabajo vía parámetro interno de `create`, sin tocar el DTO — D-148
- `GET /settings/labor-defaults` para todos los roles que dictan o añaden MO — D-149

**Verificación**
- `pnpm build` ✅ (backend) · `pnpm test -- assistant work-order settings time-entries` ✅ 41 suites, 989 tests · `pnpm test` completo: solo fallan las 6 suites preexistentes de `dev` (PrismaService).
- Frontend `pnpm build` ✅ · `pnpm lint` 15 errores y 1 aviso, todos previos (ninguno nuevo).
- qa: NO LISTO por M1 (cantidad < 0,001 se guardaba como 0) y M2 (sin tope tras convertir). Corregidos por el orquestador con tests → listo.
- Docker local desde cero: migración aplicada; smoke de `labor-defaults`, `lookup/work-orders` (total; `pageSize` > 20 → 400) y `lookup/vehicles` ✅.
- `node scripts/docs/generate.mjs --check` ✅.
- Aprobado por el usuario.

**Pendiente / riesgos**
- Matrículas extranjeras dictadas no se reconocen (`extractPlate` solo formatos españoles); escritas o elegidas sí. Va a T-0020 (tokenización, D-097).
- T-0020 (seguridad): endpoints de búsqueda sin limitador propio; `lookup/vehicles` abre lectura mínima a RECEPTIONIST; OT con matrícula temporal; `labor-defaults` para todos los roles. Registrado en `architecture/security.md` (SEC-28 a SEC-31).
- Parpadeo de ~250 ms en el buscador (lista sin filtrar durante el debounce).
- Sin tests de frontend (D-132). Sin e2e HTTP con guards reales.
- Reformateo de prettier en `work-order-status.ts` y `settings.service.ts` (sin cambio de comportamiento).
- La búsqueda de matrícula por tramos no encuentra una matrícula solo de letras con separadores distintos («AB CD» frente a «ABCD»).
- Siguiente: T-0023 (crear cita por voz), `/nuevo-prompt T-0023` antes de lanzarla.
