# T-0018a · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-01 · T-0018a · iteración 1 · opus-5.5/alto (modo plan; agentes backend y qa)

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


## 2026-12-01 · T-0018b · iteración 1 · opus-5.5/alto (modo plan; agentes backend ×4, qa, security)

**Resultado:** hecho — IA, voz a texto y plan en backend, sin interfaz. Groq real sin probar.

**Cambios**
- `apps/backend/src/ai/` — `AiModule` nuevo: `LlmProvider.completeJson` y `SpeechToTextProvider.transcribe` (Groq Whisper, OpenAI, Gemini; URL fija, `language: es`, `temperature: 0`, vocabulario fijo). `ai-settings.service.ts` y proveedores movidos desde `estimations/`.
- `ai/providers/` — `errorForStatus` sin cuerpo de respuesta; `AiProviderError.kind` + `UNSUPPORTED_AUDIO`/`TOO_LARGE`/`EMPTY`; `sameServiceKey`.
- `estimations/lib/ai-estimation.ts` — F-EST como caso de uso; comportamiento y tests sin cambios.
- `estimations/lib/job-text.ts` — `tokenizePersonalData`/`reinjectPersonalData` (`[MATRICULA_n]`, `[TELEFONO_n]`, `[CORREO_n]`, `[DNI_n]`); `sanitizeForAi` intacto.
- `assistant/` — intérprete con LLM (prompt, `parseAssistantActions` esquema v1, composición D-098, respaldo del analizador de fichajes); matrículas y correos dictados normalizados antes de tokenizar; resolución y appliers de `ADD_LABOR`, `ADD_MATERIAL`, `CREATE_WORK_ORDER`; aprobación; `redictate` conserva elecciones; audio multipart (MIME + firma, 2 MB, memoria); `settings/test` con WAV de silencio; STT efectivo (D-094) y `capabilities.missing` real; limitador en el servicio; `source: VOICE_BROWSER`.
- `prisma/migrations/20261201120000_assistant_interpretation/` — aditiva: `AssistantDraft.notUnderstood`, `notice`.
- `work-order-services` — `createService` con tercer parámetro interno `{serviceTemplateId}`; exports en `WorkOrderServicesModule` y `WorkOrderPartsModule`. Se elimina `assistant-rate-limit.interceptor.ts`.
- `apps/platform-*` — `voiceAi` en `FEATURES`, esquemas y fixtures del contrato v1, etiqueta "Asistente de voz con IA" en `platform-web`; `features.spec` comprueba que el `COMPLETO` sembrado es subconjunto del catálogo.
- Docs de plataforma (`platform-contract.md`, `platform.md`, `deployment-vps.md`) ya actualizados.
- `apps/backend/test/assistant-spike.ts` (opcional, con `GROQ_API_KEY`) y `assistant/assistant-phrases.spec.ts`: 20 frases de fichajes (T-0018a) + 16 de MO/material/crear OT con LLM simulado.

**Decisiones:** D-115 a D-126.

**Verificación**
- `pnpm build` backend ✅ · assistant+estimations+ai+time-entries+work-order 39 suites, 771/771 ✅ · `pnpm test` completo: 21 fallos = línea base de `dev`.
- platform-api 207/207 ✅ · e2e con BD 372/372 ✅ · platform-web build y 113/113 ✅ · `generate.mjs --check` ✅.
- qa: LISTO. security: APTO (P3 corregidos: teléfonos con separadores, DNI, correos dictados, una OT por borrador, `fieldSize`).
- Manual en Docker: sin la feature, MO → "no incluido en el plan"; con ella, STT Groq efectivo y `missing` STT_KEY; audio sin clave → 400 en español; audio falso → 415; >2 MB → 413; `settings/test` ok:false con motivo; logs sin texto ni audio.

**Pendiente / riesgos**
- Validar con Groq real y STT real (webm/mp4 en Gemini, latencia): ejecutar `test/assistant-spike.ts`.
- Las 30 frases del diseño no existían en el repo: se hicieron 20 + 16.
- SEC-26 (datos personales residuales; doble aplicación) y SEC-27 (`GET /settings` devuelve claves cifradas al ADMIN): tarea aparte.
- Búsqueda de material limita a 200 candidatos.
- `CREATE_WORK_ORDER` no enlaza la plantilla en `WorkOrdersService.create` (se enlaza por parámetro interno, D-117).
- Sin integración con Postgres real ni e2e HTTP con JWT.
- 21 tests rotos y lint masivo siguen en `dev` (tareas aparte).
