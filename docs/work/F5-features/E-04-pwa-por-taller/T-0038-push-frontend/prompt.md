---
id: T-0038
titulo: Activar y configurar los avisos push en la app
fase: F5-features
tipo: feature
feature: F-PWA
prioridad: P2
estado: preparado
creado: 2026-12-06
epica: E-04
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend, qa, security]
rama: feat/T-0038-push-frontend
depende_de: [T-0036, T-0037]
---

# T-0038 · Push: frontend

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0038`.
¿Por qué esta configuración? Es solo frontend y el contrato ya está cerrado (spec y API de T-0037), así que sonnet basta; pero toca el service worker y redirige al abrir un aviso (riesgo de redirección abierta), por eso esfuerzo alto, modo plan y revisión de `security` al final.

## Objetivo

El usuario activa los avisos con un toque desde `/cuenta/app` (en iPhone, solo con la app instalada), elige cuáles recibe, puede enviarse un aviso de prueba y gestionar sus dispositivos. Al tocar un aviso, la app se abre o se enfoca en la pantalla que corresponde; si no hay sesión, pasa por el login y vuelve a ella. Al cerrar sesión se da de baja el dispositivo. Si el servidor no tiene push configurado, la sección de avisos ni aparece (D-243).

## Ya hecho (reutilizar, no repetir)

- **T-0036**: `src/sw.ts` (precache, navegación con `offline.html`, `SKIP_WAITING`; **sin** `push` ni `notificationclick`), `shared/pwa/` (`register-sw.ts`, `display-mode.ts`, `install*.ts`, `sw-routing.ts`), y `features/account/pages/account-app-page.tsx` con solo el bloque «Instalar app» (ruta `cuenta/app` en `router.tsx:302`, y entrada en el menú de usuario).
- **T-0037** (API completa, D-285 a D-293): `GET /push/config`, `POST` y `DELETE /push/subscriptions`, `GET /push/subscriptions?endpointHash=`, `DELETE /push/subscriptions/:id` y `/all`, `GET` y `PUT /push/preferences`, `POST /push/test`. Contratos y errores (503, 409, 429, 400) en `apps/backend/src/push/push.controller.ts` y `dto/`; texto de los avisos y `kind` por rol en `spec.md` §4.4 y §6.3.
- `/schedule` **ya lee `?date=AAAA-MM-DD`** (`features/schedule/pages/schedule-page.tsx:99`): el aviso de cita sin OT puede apuntar ahí. Era una duda del spec.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-04-pwa-por-taller/spec.md` §4.4 (estados de la pantalla y tabla de avisos), §6.3 (endpoints y `kind` por rol), §6.7 (limpieza), §7.1 (`push`, `notificationclick` y `safeInternalPath`), §7.4 (vuelta tras el login), §9 (iPhone) y §10 «T-0038». **Es el contrato: si el prompt y el spec difieren, manda el spec.**
- D-239, D-243, D-244, D-263 a D-265 y D-269 (`docs/decisions/LOG.md`); `docs/architecture/security.md`: SEC-39, SEC-40 y SEC-41
- `apps/frontend/src/sw.ts` (34 líneas, aquí van `push` y `notificationclick`) y `shared/pwa/sw-routing.ts` (+ test) donde viven `NAVIGATION_DENYLIST` y las constantes del SW
- `apps/frontend/src/features/account/pages/account-app-page.tsx` y `shared/ui/install-app.tsx` (patrón de hook y diálogo; añadir aquí la sección de avisos y «Mis dispositivos»)
- `apps/frontend/src/features/auth/model/auth-store.tsx:48` (`logout()` hoy hace `clearToken()`, `setAuthToken(null)` y `queryClient.clear()`: la baja del push va **antes**) y `features/auth/components/login-form.tsx:30` (hoy `navigate('/dashboard')`)
- `apps/frontend/src/app/router.tsx:75` (`RequireAuth` redirige a `/login` sin guardar la ruta de origen)
- `apps/frontend/src/shared/api/query-keys.ts` (claves nuevas de push) y `shared/api` (`httpRequest()`); primitivas: `components/ui/switch.tsx`, `alert-dialog.tsx`, `button.tsx` y `shared/ui/toast.tsx`
- `apps/backend/src/push/push.controller.ts` y `dto/subscribe-push.dto.ts` (forma exacta de las peticiones)

## Requisitos / criterios de aceptación

Los de `spec.md` §10 «T-0038». En resumen, todos verificables:

- [ ] **`pushState(env)`** pura y con Vitest: `'unsupported' | 'ios-needs-install' | 'denied' | 'default' | 'granted-unsubscribed' | 'subscribed' | 'disabled-server'`, con un caso por rama (incluido iPhone sin instalar, sin `PushManager` y `enabled: false`).
- [ ] **`/cuenta/app`** (§4.4): sin `enabled`, la sección de avisos **no aparece** y solo queda «Instalar app». Mensajes de cada estado con el texto del spec. «Activar avisos» solo desde un gesto: `Notification.requestPermission()`, luego `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` y `POST /push/subscriptions`; `applicationServerKey` sale de `GET /push/config`, nunca de una constante. Un **409** → `unsubscribe()` y nueva suscripción.
- [ ] **Preferencias**: interruptores solo de los `kind` que devuelve `GET /push/preferences` para el rol, con `PUT` al cambiar; «Enviar aviso de prueba» (`POST /push/test`; 503 y 429 con mensaje claro).
- [ ] **«Mis dispositivos»**: lista de `GET /push/subscriptions?endpointHash=<sha256 hex del endpoint>` con `deviceLabel`, fecha y «Este dispositivo»; «Quitar» y «Quitar todos» (con `AlertDialog` de confirmación). La UI nunca ve ni muestra el `endpoint` ajeno.
- [ ] **Resincronización** (D-265): en cada arranque con sesión y suscripción existente, se reenvía con `POST` (upsert); si su `applicationServerKey` no coincide con la de `/push/config`, se da de baja y se vuelve a suscribir. Sin permiso concedido o sin `enabled`, no se hace nada ni se pide permiso.
- [ ] **Cerrar sesión** (§6.7, D-263 y D-269), **antes** de `clearToken()`: `DELETE /push/subscriptions { endpoint }` (máx. 3 s, sin bloquear el cierre si falla), `subscription.unsubscribe()` y `registration.getNotifications()` → `close()`. Un 401 por JWT caducado **no** da de baja la suscripción, y tampoco el cierre de sesión por expiración.
- [ ] **Service worker** (§7.1), en `src/sw.ts`:
  - `push`: valida `event.data.json()` (`v === 1`, `title` y `body` string ≤ 120, `tag` ≤ 64 —si es más largo, se rechaza—, `icon` solo si empieza por `/api/public/pwa/` o por `/icons/`, `url` por `safeInternalPath`); `showNotification` con `badge: '/icons/badge-72.png'` y `data.url`. Payload no válido, ausente o con JSON roto → aviso genérico «Gestión Taller» · «Tienes un aviso nuevo» con `url: '/'` (nunca un push sin notificación).
  - `notificationclick`: `close()`, `safeInternalPath(data.url)` **otra vez**, `clients.matchAll({ type: 'window', includeUncontrolled: true })` **ignorando** las ventanas cuyo `pathname` empieza por `/tv/`; si queda alguna: `focus()` y `postMessage({ type: 'NAVIGATE', url })` (la app navega con el router; si no responde, `navigate(url)`); si no, `clients.openWindow(url)`.
  - **No** se gestiona `pushsubscriptionchange` (D-265).
- [ ] **`safeInternalPath`** en `shared/pwa/safe-internal-path.ts` (sin dependencias de DOM ni de React, para importarla en el SW y en el login), con los casos de §10 en Vitest: devuelven `/` `/\evil.com`, `/%5Cevil.com`, `/\t/evil.com`, `//evil.com`, `https://evil.com`, `javascript:alert(1)`, `/login`, `/settings/users` y una cadena con `\u0000`; pasan intactas `/work-orders/<uuid>`, `/asistente/por-aprobar` y `/schedule?date=2026-12-05`. Prefijos permitidos: `/work-orders/`, `/asistente`, `/schedule`, `/workflow`, `/dashboard` y `/cuenta/app`.
- [ ] **Vuelta tras el login** (§7.4): `RequireAuth` guarda la ruta interna en `sessionStorage['gestion_taller_after_login']` al redirigir a `/login`; el login la pasa por `safeInternalPath` y navega con `navigate()`, **nunca** con `location.href`. `/login` no está en la lista, así que nunca vuelve a sí mismo. La app escucha el `NAVIGATE` del SW y navega con el router.
- [ ] **Mensajes del SW y `register-sw.ts`**: `NAVIGATE` solo se acepta del propio SW (mismo origen, `event.source` del `serviceWorker`) y su `url` se vuelve a validar.
- [ ] **UI**: solo tokens semánticos y componentes compartidos (regla 4), claves de `query-keys.ts` y `httpRequest()` (regla 5), copy en español, `AlertDialog` para las confirmaciones. Todo el flujo funciona en móvil y no depende del puntero.
- [ ] **Tests** (Vitest, lógica pura; el SW se prueba extrayendo su validación a `shared/pwa/`): `pushState`, `safeInternalPath`, validación del payload (v ≠ 1, título largo, `tag` de 65, `icon` externo, JSON roto), resolución de la ventana en `notificationclick` (ignora `/tv/`) y la resincronización por cambio de clave.
- [ ] Docs: `node scripts/docs/generate.mjs`; `features.md` (F-PWA); SEC-39 a SEC-41 con lo implementado.
- [ ] Changelog: «Avisos en el móvil: aprobaciones del asistente, trabajos asignados y alertas de tiempo en estado; cada uno se puede desactivar.»

## Fuera de alcance

- Cambios en el backend (cerrado en T-0037). Si algo del contrato no encaja, se anota en el `log.md` y se pregunta, no se toca.
- Prueba en Android e iPhone reales y con avisos de verdad (T-0039): aquí, con el stack TLS local y un aviso de prueba.
- Citas nuevas o movidas y otros avisos (D-239).
- Funcionamiento sin conexión más allá de `offline.html`.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna: el spec las cierra (D-243 a D-245, D-263 a D-265 y D-269).

## Notas operativas (incidencias de T-0035 a T-0037)

- En el frontend `pnpm lint` tiene 16 errores previos (react-hooks): comprobar que no aparecen nuevos, no arreglar los previos. En el backend **no** se ejecuta `pnpm lint` (lleva `--fix`), aunque aquí no se toca.
- Probar la instalación y los avisos en el stack **TLS** (`https://localhost`, con la CA de Caddy en el llavero), no en `:8080`: allí el manifiesto queda en otro origen (D-276). Para recibir un aviso real hace falta VAPID en el `.env` del stack (`pnpm push:vapid-keys` del backend) y `WEB_PUSH_SUBJECT`.

## Plan sugerido por agente

1. **frontend**: `safeInternalPath` y la lógica pura (`pushState`, validación del payload); luego `push` y `notificationclick` del SW, el cliente de la API y la sección de avisos y dispositivos de `/cuenta/app`.
2. **frontend**: baja al cerrar sesión, resincronización al arrancar, `after_login` en `RequireAuth` y el login, y el `NAVIGATE` del SW.
3. **qa**: casos hostiles de `safeInternalPath` y del payload, y regresión del cierre de sesión y del login.
4. **security**: revisa SEC-39 a SEC-41 sobre el diff: redirección abierta, `postMessage`, `endpoint` en pantalla y logs, y que ninguna ruta del SW intercepte `/api` ni `/tv/*`.

## Verificación

```bash
cd apps/frontend && pnpm build && pnpm test            # incluye node --test server.test.cjs
cd apps/frontend && pnpm exec eslint src/sw.ts src/shared/pwa src/features/account src/features/auth src/app/router.tsx
cd /Users/sergio/Code/gestion-taller && node scripts/docs/generate.mjs --check
# Stack TLS local con VAPID: iniciar sesión → /cuenta/app → «Activar avisos» → «Enviar aviso de prueba» → tocar el aviso (abre /cuenta/app)
# Cerrar sesión: la fila de «Mis dispositivos» desaparece y no llegan más avisos
# Sin VAPID en el servidor: GET /api/push/config → {"enabled":false} y /cuenta/app solo muestra «Instalar app»
```
