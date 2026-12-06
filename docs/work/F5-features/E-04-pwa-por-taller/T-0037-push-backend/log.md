# T-0037 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-06 · iteración 1 · opus/high (orquestación)

**Resultado:** hecho — implementado y verificado; pendiente de commit y merge (usuario). `qa` LISTO · `security` NO APTO (1 P1) → corregido → APTO en segunda revisión.

**Cambios**
- Orden: `backend` A (infraestructura) → `backend` B (avisos y cron) → `qa` y `security` en paralelo.
- `apps/backend/prisma/migrations/20261206094014_push_notifications/` — `PushKind`, `PushSubscription`, `UserPushPreference`, `WorkOrderStatusAlertPush`. `schema.prisma`.
- `apps/backend/package.json` — `web-push` 3.6.7 y `@types/web-push` 3.6.4 fijados; script `push:vapid-keys` (`prisma/scripts/generate-vapid-keys.ts`).
- `apps/backend/src/push/` (`@Global`) — `push-config.ts` (las tres variables o ninguna; subject `mailto:`/`https://`; claves en pareja; si falla, desactivado con `warn`), `push.controller.ts` (8 endpoints de §6.3), `PushService` (`enqueue`, `enqueueBatch`, `mark`/`discardSince`, `flush`, `dispatch`), `PushFlushInterceptor` (`APP_INTERCEPTOR` + `AsyncLocalStorage`), `push-sender.service.ts` (cola de concurrencia 4, tope 5.000; 201/404/410/403/400/413/429/5xx), `push-subscriptions.service.ts`, `push-preferences.service.ts`, `push-rate-limiter.service.ts` (20/min y 5/min), `push-cleanup.service.ts` (03:30), `push-status-alert.service.ts` (`*/5`), `lib/` (`push-endpoint`, `push-kinds`, `push-keys`, `device-label`, `shop-open`), `testing/`.
- Avisos enganchados en `assistant/assistant-drafts.service.ts`, `work-slots/work-slots.service.ts`, `shop-day/shop-day.service.ts` (`autoPlan`) y `work-order-services/work-order-services.service.ts`.
- Entorno: variables comentadas en `.env.instance.example`; pasan al backend en `docker-compose.yml`, `.prod.yml` e `.instance.yml`. Docs: `deployment-vps.md` §3 («Avisos push»), `architecture/backend.md`, `_generated/`.

**Decisiones** (`decisions/LOG.md`, D-285 a D-293; ADR 0008)
- Contexto push de la petición con el actor; `flush()` lo excluye siempre de los destinatarios. — D-285
- `mark()`/`discardSince()` para acciones que capturan el fallo y siguen (`applyOne`). — D-286
- `endpoint` solo en forma canónica (`normalizePushEndpoint`); WHATWG y `url.parse` deben coincidir. — D-287
- `enqueueBatch` para el trabajo sin petición (cron). — D-288
- `PushService` con `@Optional()` en los servicios de negocio. — D-289
- Cola con tope 5.000; petición fallida no envía; `createdAt` se reinicia al reasignar. — D-290
- `web-push` 3.6.7 (no 4.x); `warn` al arrancar con push desactivado; compose con `:-`. — D-291
- Alerta de tiempo en estado trata `CLOSURE` como cerrado. — D-292
- Sin aviso de asignación en `split`, fichaje ni `applyTemplate`; en `autoPlan` solo por filas escritas. — D-293

**Verificación**
- `pnpm build` ✅
- `jest src/push` ✅ 11 suites / 224 tests
- Suites push, assistant, work-slots, shop-day y work-order-services ✅ 78 suites / 2.307 tests
- `pnpm test` completo: 6 suites / 21 tests en rojo, los mismos que ya fallaban en `dev` (customers, vehicles, capacity, security/tenant-isolation). `settings-logo.http` y `cors` fallan a veces con carga; pasan solos.
- Grep de `rejectUnauthorized` / `NODE_TLS_REJECT_UNAUTHORIZED` en `src`: vacío. `env-check.test.sh` ✅. `generate --check` ✅.
- Docker local sin VAPID: `warn` al arrancar; `/push/config` → `{enabled:false}`; `POST /push/test` → 503.
- Docker local con VAPID: `enabled:true`. Mecánico suscrito; mano de obra asignada → 201 en 82 ms; aviso `MECHANIC_ASSIGNMENT` a FCM → 410 (token falso) y suscripción borrada. Log solo con `kind`, `host`, `statusCode`.

**Revisión de security**
- P1 corregido: diferencial de parsers. Validación con WHATWG `URL`, envío con `url.parse()` de `web-push`: `https:fcm.googleapis.com/x` iba a localhost:443 y `%2E` en el host a un host arbitrario. Cerrado con D-287.
- P3 corregidos: `createdAt` al reasignar, tope de cola, eventos tardíos de petición fallida, documentado el upsert de preferencias (D-290).

**Pendiente / riesgos**
- T-0038: front, `safeInternalPath` en el SW y en el login, `DELETE` al cerrar sesión, lista con «Quitar».
- Node ≥ 22.21: `NODE_USE_ENV_PROXY` haría que el agente use el proxy del entorno. Vigilar al subir la imagen de Node.
- Limitadores en memoria y por proceso.
- Deuda: `work-slots` y `shop-day` no cumplen prettier desde antes; `WorkSlotView` sin usar en `shop-day`; `auth/tenant.guard.ts` sin uso.
