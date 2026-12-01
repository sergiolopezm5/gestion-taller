# T-0018a · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-01 · iteración 1 · opus-5.5/alto (modo plan; agentes backend y qa)

**Resultado:** hecho — núcleo del asistente en backend, sin interfaz ni IA.

**Cambios**
- `apps/backend/prisma/migrations/20261201100000_assistant_drafts/` — migración aditiva: tabla `AssistantDraft`, enums `VoiceSttProvider`, `AssistantDraftStatus`, `AssistantDraftSource`; en `TenantSettings`: `voiceAssistantEnabled`, `voiceAiAllowed`, `voiceSttProvider` (nullable), `voiceSttModel`, `voiceSttApiKey*`.
- `apps/backend/src/assistant/` — módulo nuevo: controller con 11 rutas `/assistant/*`; servicios de borradores, resolución, ajustes y capacidades; registro de appliers; limitador en memoria + interceptor; cron diario de caducidad. `lib/`: analizador de fichajes, normalizador de matrículas habladas, política de roles, límites y errores.
- `apps/backend/src/app.module.ts` — `ScheduleModule.forRoot()` y `AssistantModule`.
- `apps/backend/src/time-entries/time-entries.module.ts` — exporta `TimeEntriesService`.
- `apps/backend/src/common/guards/roles.guard.ts` — exporta `IMPLIED_ROLES` (sin cambio de comportamiento).
- `apps/backend/src/estimations/lib/job-text.ts` — exporta `PLATE` (sin cambio de comportamiento).
- `apps/backend/prisma/scripts/set-tenant-features.ts`, `scripts/lib/args.ts` — `tenant:features --voice-ai on|off`; columna `voiceAiAllowed` en `--list`; `--plate-lookup` pasa a opcional (al menos uno).
- `apps/backend/tsconfig.build.json` — excluye `**/testing/**` (fake de Prisma para tests).
- `docs/deployment-vps.md` §5.1; `docs/product/features.md` (F-VOICE).

**Decisiones** (D-104 a D-114)
- `notice` y `notUnderstood` se derivan al responder; no se guardan — el esquema del spec no cambia.
- Cada acción lleva `warnings[]` — avisos sin bloquear (p. ej. "Se parará el fichaje de la 5678 FGH").
- Coincidencia parcial única por dígitos → READY con `resolved.partialMatch: true` — se resalta, no bloquea.
- Asistente desactivado → `POST /assistant/drafts` 403; leer, confirmar y descartar los existentes sigue.
- `PATCH` del `transcript` solo guarda; reinterpretar es `redictate` (T-0018b).
- Limitador en ventanas deslizantes de 60 s y 24 h; constantes en `assistant/lib/assistant-limits.ts`.
- Borrador ajeno → 404 también para ADMIN en `confirm` y `discard`; ADMIN ve, corrige, aprueba y rechaza cualquiera del taller.
- Matrícula sin coincidencia ni OT abierta → BLOCKED; sin matrícula ni OT fijada → NEEDS_INPUT (duda MISSING con las 10 OT abiertas más recientes).
- `approve`/`reject` exigen ADMIN también en el servicio (defensa en profundidad).
- Appliers en registro `type → applier`; T-0018b añade MO, material y crear OT registrando su applier.
- `capabilities.missing` incluye `STT_KEY` si hay proveedor de nube sin clave (además de `PLAN`).

**Correcciones del orquestador sobre lo entregado**
- `voiceSttProvider` era NOT NULL DEFAULT BROWSER; pasa a nullable (null = sin elegir, D-094).
- Revertido un reformateo masivo de `job-text.ts`.

**Verificación**
- `pnpm build` ✅ · 17 suites, 349/349 ✅ (assistant, time-entries, tenant-scripts, estimations; ~210 tests nuevos de qa: matriz de roles con RolesGuard real, aislamiento, caducidad, concurrencia, FAILED parcial, aprobar/rechazar, 429, ajustes, texto fuera de logs) · qa: LISTO.
- `node scripts/docs/generate.mjs --check` ✅.
- Manual en Docker local: borrador "empieza fichaje en la siete siete siete uno eme ge efe" → READY → confirmar crea el fichaje ✅; doble confirmación → 409 ✅; "Para el fichaje." para el fichaje (comprobado en BD) ✅; 1234 ABC con 3 OT → duda ✅; frase de MO → aviso "no incluido en el plan" ✅; ajustes como MECHANIC → 403 ✅; 11.ª petición/min → 429 con Retry-After ✅; el texto no aparece en los logs ✅.

**Pendiente / riesgos**
- 21 tests de 6 suites (customers, vehicles, capacity, security/tenant-isolation) fallan ya en `dev`; no relacionados (verificado en worktree de `dev`).
- `pnpm lint` lleva `--fix`: reformatea ~130 ficheros y tiene 17 errores previos en `dev`. Proponer tarea aparte.
- Para T-0018b: confirmar un borrador con acciones FAILED y PENDING_APPROVAL a la vez deja el borrador OPEN con la acción ya PENDING_APPROVAL. Revisar.
- El limitador cuenta también peticiones con cuerpo inválido (el interceptor corre antes del pipe).
- Limitador en memoria, no compartido entre réplicas (D-109).
- Tests de integración con Prisma en memoria; sin BD real ni HTTP e2e con JWT.
