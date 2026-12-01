---
id: T-0018a
titulo: Backend del asistente de voz: núcleo y fichajes
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: preparado
creado: 2026-12-01
epica: E-02
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa]
rama: feat/T-0018a-backend-asistente-nucleo
depende_de: [T-0017]
---

# T-0018a · Backend del asistente de voz: núcleo y fichajes

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0018a`.
¿Por qué esta configuración? Schema nuevo, nueva vía de escritura y roles: modo plan para aprobar el diseño del módulo antes de escribir. Sin `security` aquí: la revisión es en T-0020 (el módulo aún no llama a ninguna IA externa).

## Objetivo

El módulo `assistant` funciona **de punta a punta con texto** para los fichajes: se escribe "empieza fichaje en la 1234 BCD" o "para fichaje", el backend crea un borrador con la acción resuelta (matrícula → OT → trabajo), el autor lo confirma y se inicia o se para su fichaje con las reglas actuales. Quedan hechos los cimientos que usa T-0018b: borradores persistidos, matriz de roles, concurrencia, caducidad, limitador y ajustes. **No hay IA ni audio en esta tarea.**

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-02-asistente-voz/spec.md`: §Propuesta funcional (Acciones, Reglas, Matriz de roles, Resolución), §Entidad de borrador, §Impacto técnico, §Modelo de amenazas y §T-0018a. Es la fuente; no repitas su contenido en el código ni en el log
- `docs/decisions/0005-asistente-voz.md`, y D-087 a D-103 en `docs/decisions/LOG.md`
- `docs/architecture/backend.md` (módulos, DTO, Prisma) y `docs/architecture/security.md` §invariantes de tenant
- `apps/backend/src/time-entries/time-entries.service.ts:49` (`CAN_CLOCK_IN_ROLES`), `:269` (`startOwn`: reglas de OT editable, labor, mecánico asignado, WAITING_PARTS) y `:369` (`stopEntry`: dueño o gestión)
- `apps/backend/src/estimations/lib/job-text.ts:38-54` (`jobTokens`, `normalizeJobName`, `jobSimilarity`) y `:89` (`PLATE`)
- `apps/backend/prisma/schema.prisma:555` (`TenantSettings`, patrón `plateLookupAllowed` en `:591`) y `apps/backend/prisma/scripts/set-tenant-features.ts` + `scripts/lib/args.ts`
- `apps/backend/src/app.module.ts` (registro del módulo; falta `ScheduleModule.forRoot()`), `src/prisma/tenant-prisma.ts` (`TenantPrisma.where`)
- `apps/backend/src/estimations/estimations.controller.ts` (patrón de guards, `@Roles` y `ValidationPipe` por endpoint)

## Requisitos / criterios de aceptación

**Datos**
- [ ] Migración **aditiva**: `AssistantDraft`, `VoiceSttProvider`, `AssistantDraftStatus`, `AssistantDraftSource` y las columnas de `TenantSettings` (`voiceAssistantEnabled` por defecto `true`, `voiceAiAllowed` por defecto `false`, `voiceSttProvider`, `voiceSttModel`, `voiceSttApiKey*`) tal como las define el spec. Después, `prisma generate`

**Módulo `assistant`** (`@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` y `@Roles` explícito en todos; DTO con `ValidationPipe({ transform: true, whitelist: true })`)
- [ ] `GET /assistant/capabilities` con el estado de cada acción para el rol del usuario, el STT efectivo y qué falta. En esta tarea, `ADD_LABOR`, `ADD_MATERIAL` y `CREATE_WORK_ORDER` salen bloqueadas con "Disponible próximamente" (las activa T-0018b) y el STT efectivo es `BROWSER`
- [ ] `POST /assistant/drafts` **solo con JSON** `{ text, contextWorkOrderId? }`: normaliza, interpreta con el analizador de fichajes, resuelve y guarda el borrador `OPEN`. Un texto que no es fichaje devuelve el borrador con la tarjeta informativa y `notUnderstood`, no un error
- [ ] `GET /assistant/drafts` (`scope=mine|approval`, `status`, paginado), `GET :id`, `PATCH :id`, `POST :id/confirm`, `:id/approve`, `:id/reject` y `:id/discard`, con la matriz de roles de la spec. `approve` y `reject` son solo A y SA y operan sobre acciones `PENDING_APPROVAL` (en esta tarea no se generan, pero la máquina de estados y sus tests quedan hechos)
- [ ] `GET` y `PATCH /assistant/settings` (solo A): interruptor, proveedor y modelo de STT, clave cifrada con `CredentialCryptoService` (solo últimos 4), `voiceAiAllowed` de solo lectura. Sin `POST /settings/test` ni STT de nube (T-0018b)

**Analizador y resolución**
- [ ] Analizador **determinista** de `CLOCK_START` y `CLOCK_STOP` (sin IA), con variantes habituales ("empieza", "inicia", "comienza", "ficha", "para", "termino", "paro el fichaje"), tolerante a mayúsculas, tildes y puntuación
- [ ] Normalizador de matrículas habladas ("uno dos tres cuatro be ce de", "mil doscientos treinta y cuatro", "be de Barcelona") a `1234BCD`, formato actual y provincial antiguo, y comparación normalizando los dos lados (`Vehicle.plate` y `WorkOrder.vehiclePlateText`)
- [ ] Resolución de OT abierta (`status` distinto de DELIVERED y CANCELLED, `invoicedAt` nulo) y de trabajo para fichar, con las dudas (`doubts`) y coincidencia parcial por dígitos, según el spec. La OT fijada con `contextWorkOrderId` se verifica contra el tenant
- [ ] Aplicación con `TimeEntriesService.startOwn` y `stopEntry` con el `userId` y el rol **del JWT** (no el `authorRole` guardado). Un fallo del servicio deja la acción `FAILED` con el motivo y no rompe el resto

**Transversal**
- [ ] Reclamo de concurrencia (`revision` + `applyingAt`) en confirmar, aprobar y aplicar; el doble toque no duplica el fichaje
- [ ] `expiresAt = createdAt + 30 días`; las consultas filtran `expiresAt > now()`; `ScheduleModule.forRoot()` registrado y cron diario que borra los caducados de todos los tenants sin leer el contenido
- [ ] Limitador en memoria por usuario (10/min, 200/día, una petición en curso) y por taller (1.000/día) en `POST /assistant/drafts` y `redictate`, con 429 y `Retry-After`. Valores configurables por constantes en un solo sitio
- [ ] `pnpm tenant:features --tenant <id> --voice-ai on|off` y la columna en `--list`
- [ ] Ni la transcripción ni el texto del usuario van a los logs

**Tests (jest)**
- [ ] Matriz de roles por acción y por endpoint (M, R, AD, A, SA), incluido: R y AD no fichan, R no aprueba (403), un mecánico solo ve sus borradores
- [ ] Aislamiento: ids de otro tenant (`contextWorkOrderId`, `PATCH` de `resolved`, `:id` de borrador ajeno) dan 404 o 400 y nunca se resuelven ni aplican
- [ ] Analizador y normalizador de matrículas con una tabla de al menos 25 frases (es el embrión del juego de 30 de T-0020)
- [ ] Caducidad (el borrador vencido no aparece y el cron lo borra), concurrencia (dos `confirm` simultáneos), `FAILED` parcial y limitador (429)
- [ ] Docs: `node scripts/docs/generate.mjs`; `features.md` fila F-VOICE (madurez y notas); `deployment-vps.md` §5.1 con `--voice-ai`
- [ ] Changelog: Interno: núcleo del asistente de voz (fichajes por texto), sin interfaz todavía

## Fuera de alcance

- IA, voz a texto y audio (`multipart`), `tokenizePersonalData`, refactor de `src/ai/`, `redictate`, `ADD_LABOR`, `ADD_MATERIAL` y `CREATE_WORK_ORDER` (todo T-0018b)
- Frontend (T-0019a/b) y cambios de roles en endpoints existentes (el asistente llama a servicios, no cambia ninguno)
- `voiceAi` en el catálogo de la plataforma (T-0018b) y rate limiting global (SEC-02)

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna: D-092 a D-103 las cierran. Si el plan encuentra un choque (p. ej. la contradicción de `deployment-models.md` con D-077 sobre `license: null`, anotada en el log de T-0017), se anota en el log y no se resuelve aquí

## Plan sugerido por agente

1. **backend** (en este orden, un commit lógico cada uno): migración y ajustes → analizador y normalizador (funciones puras en `assistant/lib/`) → resolución → servicio de borradores con estados y concurrencia → controller y DTO → caducidad y limitador → script `tenant:features`
2. **qa**: tablas de frases, matriz de roles, aislamiento, concurrencia y caducidad; los tests se escriben a la vez que cada pieza, no al final

## Verificación

```bash
cd apps/backend
pnpm exec prisma migrate dev --name assistant_drafts
pnpm exec prisma generate
pnpm build
pnpm test -- assistant
pnpm test -- time-entries
cd ../.. && node scripts/docs/generate.mjs --check
```
