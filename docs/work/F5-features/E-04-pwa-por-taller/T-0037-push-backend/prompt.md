---
id: T-0037
titulo: Avisos push en el backend (suscripciones, preferencias y los tres avisos de v1)
fase: F5-features
tipo: feature
feature: F-PWA
prioridad: P2
estado: preparado
creado: 2026-12-06
epica: E-04
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security]
rama: feat/T-0037-push-backend
depende_de: [T-0034]
---

# T-0037 · Push: backend

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0037`.
¿Por qué esta configuración? Schema nuevo, peticiones salientes a servicios externos (SSRF), un interceptor global y avisos que cruzan tenants: toca seguridad y tenant, así que opus en modo plan, con `qa` y `security` al final.

## Objetivo

El backend guarda las suscripciones push de cada usuario y sus preferencias, y envía los tres avisos de v1 (D-239): asistente por aprobar (y su resultado al autor), mecánico asignado a una visita o mano de obra, y alerta de tiempo en estado. Las claves VAPID son por entorno y opcionales: sin ellas, push queda desactivado y la app arranca igual (regla 10, D-243). Sin pantalla: el front es T-0038.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-04-pwa-por-taller/spec.md` §4.4 (los avisos, destinatarios y textos), §6.1 a §6.7 (entorno, modelo, endpoints, lista blanca, envío tras el commit, cron y limpieza) y §10 «T-0037». **Es el contrato: si el prompt y el spec difieren, manda el spec.**
- `docs/decisions/0008-pwa-por-taller.md` y D-239, D-242 a D-244, D-257 a D-263, D-265, D-267, D-269 y D-270 (`docs/decisions/LOG.md`); `docs/architecture/security.md`: SEC-38 a SEC-40 y la excepción acotada al invariante de tenant (`PushSubscription.endpoint`)
- **Los números de línea del spec han derivado** (T-0033 a T-0036): localiza cada punto de enganche por el símbolo. Todos en `apps/backend/src/`:
  - `assistant/assistant-drafts.service.ts`: `confirm` (~:708, `persistOutcome` ~:760), `approve` (~:771, ~:810) y `reject` (~:820)
  - `work-slots/work-slots.service.ts`: `create`, `createInTx` (`mechanicId` ~:418-424), `update` (~:464), `syncOwnerSlots`, `syncWorkOrderSlots`, `autoPlace` y `resolvePlacement`
  - `shop-day/shop-day.service.ts`: `autoPlan` con `apply: true` (~:576 y ~:689)
  - `work-order-services/work-order-services.service.ts`: `createWorkOrderLabor` (~:499-522), `updateWorkOrderLabor` y `applyTemplate`
  - Asistente: `assistant-existing-appointment.applier.ts` (`ASSIGN_APPOINTMENT_MECHANIC`), `assistant-appointment.applier.ts` y `assistant-applier.registry.ts` (`ADD_LABOR`): confirmar que pasan por los métodos de arriba
  - `dashboard/dashboard.service.ts` y `work-orders/lib/status-alert.ts` (criterio de la alerta, `canHaveStatusAlert`); `assistant/assistant-cleanup.service.ts:15` (patrón de `@Cron`); `users/users.service.ts` (`tx.user.delete`)
- `apps/backend/package.json`: `@nestjs/schedule` ya está; **`web-push` no** (versión fijada, sin `^`, y `@types/web-push`). `.env.instance.example` y `docs/deployment-vps.md` §3 para las variables.
- No existe ningún interceptor global: ver cómo se monta el `ValidationPipe` en `main.ts` y registrar el `PushFlushInterceptor` con `APP_INTERCEPTOR` en el módulo de push.

## Requisitos / criterios de aceptación

Los de `spec.md` §10 «T-0037». En resumen, todos verificables:

- [ ] **Entorno** (§6.1): `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY` y `WEB_PUSH_SUBJECT` (`mailto:` o `https://`), las tres o ninguna, **sin valor por defecto**. Sin ellas: `warn` al arrancar sin valores, `GET /push/config` → `{ enabled: false, vapidPublicKey: null }`, `POST /push/subscriptions` y `POST /push/test` → 503, ningún envío y el cron no corre. `pnpm push:vapid-keys`. Variables **comentadas** en `.env.instance.example`, sin `CAMBIAR_` (`env-check.sh` no las exige).
- [ ] **Migración aditiva** de §6.2 (`PushKind`, `PushSubscription`, `UserPushPreference`, `WorkOrderStatusAlertPush`) y `prisma generate`. Sin fila de preferencia = activado.
- [ ] **Endpoints de §6.3** con `@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` y `@Roles` explícito; `tenantId` de `@TenantId()`. Los cinco roles pueden suscribirse; un `kind` que no aplica al rol → 400. El `GET` de dispositivos **nunca** devuelve `endpoint`, `p256dh` ni `auth`. `DELETE /push/subscriptions/all` declarado antes de `:id`.
- [ ] **Lista blanca de `endpoint`** (§6.4, SEC-38) al suscribir **y** antes de cada envío, con todos los casos de §10 (incluidos `fcm.googleapis.com.evil.com`, IP literal, puerto 8443, `user@`, punycode, punto final y `:443` válido).
- [ ] **Reasignación de endpoint entre usuarios y talleres** (D-270): mismas claves → una sola fila, ahora del usuario actual y con contadores reiniciados; claves distintas → 409 y la fila original intacta. El upsert busca solo por `endpoint`: es la **única** consulta sin `tenantId` y lleva un comentario que lo explica.
- [ ] **Envío tras el commit** (§6.5, D-260): `PushService.enqueue` + `PushFlushInterceptor` con `AsyncLocalStorage`; si el controlador falla, el buffer se descarta; un evento con `tenantId` distinto del de la petición se descarta con `warn`; cola en memoria (concurrencia 4); la petición no espera al servicio push (test con envío simulado de 5 s). `topic` ∈ {`a1`, `a2`, `m1`, `s1`, `t1`}; `url` montada por el servidor desde plantilla y UUID validado; payload ≤ 1 KB con `v: 1`.
- [ ] **Sin atajos de TLS ni de proxy**: `web-push` sin `proxy`, sin redirecciones; `grep -rn "rejectUnauthorized\|NODE_TLS_REJECT_UNAUTHORIZED" apps/backend/src` vacío (test).
- [ ] **Los tres avisos** con destinatarios y textos de §4.4 (D-244: sin matrícula, cliente ni datos personales), un aviso por destinatario y `kind` en cada petición, nunca al que hace la acción: por aprobar (`confirm` → ADMIN y SA salvo el autor), resultado (`approve` → solo si `APPLIED`; `reject` con `count === 1`), asignación del mecánico (visitas, `autoPlan` agrupado y mano de obra, comparando el mecánico de antes con el de después) y `STATUS_TIME_ALERT`. Con la preferencia desactivada, no se envía. El destinatario se calcula con su rol **actual**.
- [ ] **Cron de la alerta** (§6.6, D-262 y D-267): cada 5 min, con salvaguarda contra solapes y solo si push está activo; ventana de 72 h; `createManyAndReturn({ skipDuplicates: true })` sobre `@@unique([workOrderId, statusChangedAt])` para avisar una vez por cruce (también con dos procesos); no corre el paso de registro con el taller cerrado según `weeklySchedule` y `timeZone`, y los cruces salen agrupados en la primera pasada abierta; por tenant, sin mezclar. Limpieza diaria (03:30) de filas de alerta > 90 días y de suscripciones con `failureCount ≥ 10` y más de 30 días sin éxito.
- [ ] **Respuestas del servicio push** (§6.5): 201 → `lastSuccessAt`; 404, 410 y 403 → borra la suscripción; 400 y 413 → `warn` y `failureCount++`; 429, 5xx y timeout → `failureCount++` sin reintento. Más de 10 dispositivos por usuario → se borran los más antiguos.
- [ ] **Logs**: ninguno contiene el endpoint completo, `p256dh`, `auth` ni el payload, tampoco ante un `WebPushError` (solo `statusCode`, `endpointHost` y `kind`). Test que captura el `Logger`.
- [ ] **Limitadores**: 20 suscripciones/min y 5 pruebas/min por usuario (429). `POST /push/subscriptions` y `PUT /push/preferences` comprueban que el usuario existe en el tenant (si no, 401, SEC-05). Usuario borrado → cascada.
- [ ] **Tests de aislamiento**: A no ve ni borra las suscripciones de B; `DELETE /push/subscriptions/:id` de otro usuario o taller → 404; una OT de otro tenant no entra en la alerta.
- [ ] Docs: `deployment-vps.md` §3 (variables y salida HTTPS a los hosts push), `.env.instance.example`, `node scripts/docs/generate.mjs`, `features.md` (F-PWA) y SEC-38 a SEC-40 con lo implementado.
- [ ] Changelog: «Interno: avisos push en el servidor (asistente por aprobar, asignaciones al mecánico y alerta de tiempo en estado).»

## Fuera de alcance

- Todo el front: activar avisos, `/cuenta/app` con avisos, `push` y `notificationclick` del SW y `safeInternalPath` (T-0038).
- Citas nuevas o movidas, y cualquier otro aviso (D-239).
- Reintentos del envío y persistencia de la cola (aceptado: se pierde si el proceso cae, §6.5).
- Que el push sea feature de plan en la plataforma (D-243: para todos, solo depende de VAPID).
- Corregir el `GET /me` duplicado.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna: el spec las cierra (D-242 a D-244 y D-257 a D-270).
- Si al planificar resulta demasiado grande, el orquestador puede proponer partir en **a** (suscripciones, preferencias, lista blanca, envío e interceptor, con el aviso de prueba) y **b** (los tres disparadores y el cron), como se hizo con T-0027.

## Notas operativas (incidencias de T-0035 y T-0036)

- **No ejecutar `pnpm lint` en el backend**: lleva `--fix` y reformateó 131 ficheros ajenos en T-0035. Usar `pnpm exec eslint <ficheros tocados>`.
- El store de pnpm del usuario puede dar `EACCES`: si `pnpm install` falla, usar un store temporal y no tocar el global.
- Hay 21 fallos previos en 6 suites (customers, vehicles, capacity por fecha, security/tenant-isolation), idénticos en `dev`: comparar contra `dev`, no arreglarlos aquí.

## Plan sugerido por agente

1. **backend**: migración, módulo `push/` (config, `PushService`, interceptor, cola, lista blanca, controlador, limitadores y limpieza), script `push:vapid-keys` y variables.
2. **backend**: disparadores en asistente, visitas, `autoPlan` y mano de obra, y `PushStatusAlertService`.
3. **qa**: casos de §10 con `web-push` simulado (cero llamadas sin VAPID), aislamiento entre tenants, el cron con reloj simulado y el test del `Logger`.
4. **security**: revisa SEC-38 a SEC-40 sobre el diff: lista blanca, reasignación de endpoints, logs, interceptor y consultas sin `tenantId`.

## Verificación

```bash
cd apps/backend && pnpm exec prisma migrate dev --name push_notifications && pnpm exec prisma generate
cd apps/backend && pnpm build && pnpm test -- push assistant work-slots shop-day work-order-services
cd apps/backend && pnpm test            # comparar con los 21 fallos previos de dev
grep -rn "rejectUnauthorized\|NODE_TLS_REJECT_UNAUTHORIZED" apps/backend/src    # sin resultados
cd apps/backend && pnpm push:vapid-keys   # imprime un par de claves
bash docker/images/env-check.test.sh      # las variables opcionales no se exigen
cd /Users/sergio/Code/gestion-taller && node scripts/docs/generate.mjs --check
# Docker local: arrancar sin VAPID (GET /push/config → enabled:false) y con VAPID; confirmar un borrador del asistente y comprobar el envío en los logs (solo kind y host)
```
