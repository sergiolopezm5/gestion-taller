---
id: T-0039
titulo: Revisar la seguridad y probar la PWA en Android, iPhone y una dedicada en LAN
fase: F5-features
tipo: security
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
agentes: [security, qa, docs-keeper]
rama: chore/T-0039-seguridad-dispositivos-pwa
depende_de: [T-0035, T-0036, T-0037, T-0038]
---

# T-0039 · Seguridad, regresión y prueba en dispositivos

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0039`.
¿Por qué esta configuración? Cierra una épica con endpoint público, subida de ficheros, service worker y push: es una revisión de seguridad sobre el código final más la preparación de una prueba en dispositivos. Opus, modo plan, `security` primero.

## Objetivo

Cerrar la épica E-04. `security` revisa **SEC-36 a SEC-43** sobre el código ya mergeado y las deja cerradas o aceptadas con su D-NNN; `qa` hace la regresión de lo que E-04 ha tocado; `docs-keeper` completa los huecos de `deployment-vps.md`. La prueba en Android, iPhone, escritorio y una dedicada en LAN **la hace el usuario** con un guion que esta tarea deja listo en el `log.md` y con el stack local preparado. Sin ella, la épica no se da por cerrada.

## Ya hecho (no repetir, solo verificar)

- T-0035 a T-0038 mergeadas en `dev` (logo, PWA, push back y push front; D-271 a D-298). Sus `log.md` listan los riesgos que dejaron: **léelos primero**.
- `deployment-vps.md` ya cubre: variables VAPID, subject como buzón de soporte, salida 443 a los hosts push (§3 «Avisos push»), instalar exige HTTPS, rotación de `appKey` e **interruptor de emergencia del SW** (§10.9) y la CA interna en LAN (§10.6). Falta lo listado en «Docs» más abajo.
- `security.md` ya tiene SEC-36 a SEC-43 con el estado que dejó cada tarea (`verifica T-0039` en SEC-36).

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-04-pwa-por-taller/spec.md` §10 «T-0039» (matriz de dispositivos), §12 (riesgos), §8 (dedicadas en LAN) y §9 (iPhone). **Es el contrato.**
- `docs/architecture/security.md`: filas SEC-36 a SEC-43 y las «Excepciones acotadas» al invariante de tenant (`PushSubscription.endpoint`, D-270)
- Los `log.md` de T-0035, T-0036, T-0037 y T-0038 (sección «Pendiente / riesgos»)
- `docs/deployment-vps.md` §3 «Avisos push», §10.6, §10.9 y §11 (no tocar la plataforma)
- Código a revisar: `apps/backend/src/settings/` (`public-pwa.controller.ts`, `branding.service.ts`, `lib/{logo,manifest,sharp,rate-limiters,serial-queue,lru}.ts`), `apps/backend/src/display-screens/` (`logo.png` de la TV), `apps/backend/src/push/` (`lib/push-endpoint.ts`, `push-subscriptions.service.ts`, `push-sender.service.ts`, `push-flush.interceptor.ts`, `push-status-alert.service.ts`), `apps/frontend/src/sw.ts` y `shared/pwa/`, `docker/proxy/caddy/common.caddy`, `apps/frontend/server.cjs`, `docker/images/nginx.conf`
- Stack de prueba: compose TLS local `taller-tls-local` (CA de Caddy en el llavero) y `scripts/production/tests/proxy-tls.test.sh`

## Requisitos / criterios de aceptación

- [ ] **`security`** revisa SEC-36 a SEC-43 sobre el código final y devuelve APTO / APTO CON CAMBIOS / NO APTO por fila. Cada fila queda **cerrada o aceptada con un D-NNN**; lo que no sea P3 se corrige en esta tarea. Además comprueba expresamente:
  - **SEC-36 (pendiente de T-0035)**: tope de la cola y límite por tenant del semáforo de `sharp`; `pnpm audit` de `sharp` y de las dependencias de `vite-plugin-pwa` (avisos moderados de `glob` y `minimatch` vía `workbox-build`, solo en el build); JPEG Ultra HDR → 422.
  - **SEC-37**: LRU del logo de la TV (hoy lee el `bytea` sin caché, riesgo de T-0035); 404 idéntico entre clave mala, inexistente y sin logo; `k` en la URL nunca monta peticiones fuera de `/api/public/pwa/`.
  - **SEC-38 y SEC-40**: lista blanca y forma canónica del `endpoint`, reasignación entre usuarios y talleres, y la **única consulta sin `tenantId`** (comentada y limitada al upsert). Con `grep -rn "rejectUnauthorized\|NODE_TLS_REJECT_UNAUTHORIZED" apps/backend/src` vacío.
  - **Node ≥ 22.21 y `NODE_USE_ENV_PROXY`** (riesgo de T-0037): que el agente de `web-push` no pase por un proxy del entorno; dejarlo documentado o fijado en las imágenes.
  - **SEC-39**: ninguna `url` del servidor ni del aviso permite salir del origen (`safeInternalPath` en el SW, en el login y en `NAVIGATE`); la ruta guardada tras el login (`sessionStorage`) y su residual tras una caducidad.
  - **SEC-41**: el SW no intercepta `/api/*` ni `/tv/*`, `sw.js` sirve con `no-cache` en `server.cjs` **y** `nginx.conf`, y el **interruptor de emergencia funciona de verdad** (ver la matriz).
  - **SEC-42 y SEC-43**: `camera=(self)` sin código que use la cámara; CA interna documentada.
  - Que el payload descifrado de un aviso real no lleva matrícula, nombre ni teléfono (campos de §6.5 del spec).
- [ ] **`qa`**: regresión con tests, sin código de producción:
  - Login, barra lateral con y sin logo, Ajustes > Empresa (subir, cambiar y quitar), `/cuenta/app`, asistente de voz y agenda.
  - **TV por HTTPS y por HTTP** (D-170): logo, `/icons/*` y `/api/display/*` sin redirección; `/vite.svg` ya no existe.
  - Aislamiento: el ADMIN del taller A no ve ni borra el logo, las suscripciones ni las preferencias del taller B; una OT de otro tenant no entra en la alerta del cron.
  - Suites: `settings`, `display-screens`, `push`, `assistant`, `work-slots`, `shop-day` y `work-order-services` en verde; en el resto, **solo los 21 fallos previos de `dev`** (customers, vehicles, capacity por fecha, tenant-isolation).
  - Si faltan tests de algo que la revisión de `security` encuentre, se escriben aquí (regla 8).
- [ ] **Preparar la prueba en dispositivos** (esta tarea la deja lista; la ejecuta el usuario):
  - Stack TLS local con VAPID (`pnpm --silent push:vapid-keys`, `WEB_PUSH_SUBJECT` con un buzón de soporte de prueba), datos de ejemplo y un taller con logo, accesible desde el móvil por IP de la LAN con la raíz de Caddy instalada.
  - En el `log.md`, el **guion** con la matriz de §10 del spec (17 casos × Android Chrome, iPhone Safari 16.4+ y escritorio Chrome) como tabla vacía para que el usuario anote ✔ / ✘ y la observación de cada celda, con los comandos exactos de cada caso (p. ej. cambiar `alertAfterMinutes` a 5 para la alerta, publicar el `sw.js` de baja y `tenant:app-key --rotate`).
  - Caso **dedicada en LAN** (`TALLER_TLS_MODE=internal`, IP fija): instalar la raíz en un Android y en un iPhone; anotar si Chrome genera WebAPK o un acceso directo (spike pendiente de T-0034), SW y modo sin conexión, push con salida a internet y, **sin** VAPID, la sección de avisos oculta.
- [ ] **Resultado de la prueba**: el usuario rellena la matriz y la tarea no se cierra con celdas sin probar sin su aprobación explícita. Cada ✘ da un bug con `/nuevo-prompt` (o se corrige aquí si es pequeño), con su test.
- [ ] **Docs** (`deployment-vps.md`): solo lo que falte tras verificar:
  - §10.6: **SEC-43**: la raíz de la CA interna no tiene restricción de nombres; instalarla solo en dispositivos del taller, quitarla al dar de baja a alguien, proteger `caddy_data` en las copias igual que la BD y preferir `auto` con un dominio real siempre que se pueda.
  - Rotación de la clave VAPID: invalida todas las suscripciones y cada dispositivo vuelve a suscribirse al abrir la app con la sesión iniciada (D-265).
  - Resultado del WebAPK en LAN sin salida a Google (de la prueba).
  - `/release-check`: añadir a su lista `pnpm audit` del backend (sharp y web-push fijados) y la versión de Node frente a `NODE_USE_ENV_PROXY`.
- [ ] **Cierre de la épica**: `README` de E-04 con todas las tareas en `hecho`, `STATUS.md` actualizado, `features.md` F-PWA con el estado final y los riesgos residuales aceptados con su D-NNN.
- [ ] Changelog: «Interno: revisión de seguridad y prueba en dispositivos de la app instalable.»

## Fuera de alcance

- Funcionalidades nuevas (fotos con la cámara, avisos de citas, push como feature de plan).
- SEC-02 (login sin rate limit, P0) y el resto de la deuda de seguridad previa a E-04: siguen bloqueando el lanzamiento a clientes, pero no son de esta épica; solo se menciona en el informe.
- La plataforma (`apps/platform-*`).
- Arreglar los 21 fallos previos de la suite ni los 16 errores previos de lint del frontend.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna de producto. Si la revisión de `security` propone endurecer algo que cambie el comportamiento (p. ej. caducar las suscripciones al caducar el JWT, que D-269 rechazó), se plantea al usuario con opciones; no se decide solo.

## Notas operativas (incidencias de la épica)

- **No ejecutar `pnpm lint` en el backend** (lleva `--fix` y reformateó 131 ficheros en T-0035); usar `pnpm exec eslint <ficheros>`.
- El store de pnpm del usuario puede dar `EACCES`: usar un store temporal para instalar.
- Probar siempre en el stack **TLS** (`https://localhost` o la IP de la LAN), no en `:8080` (D-276).
- Antes de preguntar si la tarea está lista: levantar el stack local borrando la ejecución anterior y dar al usuario los comandos y el guion (memoria `docker-local-antes-de-cerrar`).

## Plan sugerido por agente

1. **security**: revisión de SEC-36 a SEC-43 sobre el código final, con el informe por fila y los P1/P2 a corregir.
2. **qa**: tests de regresión y de lo que encuentre `security`; suites en verde frente a `dev`.
3. **orquestador**: corrige lo que sea P1/P2, levanta el stack local y deja el guion en el `log.md`; el usuario prueba y rellena la matriz.
4. **docs-keeper**: huecos de `deployment-vps.md` y `/release-check`, SEC-36 a SEC-43 con su estado final y D-NNN, README de la épica, `STATUS.md` y changelog.

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test -- settings display-screens push assistant work-slots shop-day work-order-services
cd apps/backend && pnpm test                      # solo los 21 fallos previos de dev
cd apps/backend && pnpm audit --prod              # sharp, web-push y compañía
grep -rn "rejectUnauthorized\|NODE_TLS_REJECT_UNAUTHORIZED" apps/backend/src     # sin resultados
cd apps/frontend && pnpm build && pnpm test      # incluye node --test server.test.cjs
bash docker/images/nginx-routes.test.sh && bash docker/images/env-check.test.sh
bash scripts/production/tests/proxy-tls.test.sh
cd /Users/sergio/Code/gestion-taller && node scripts/docs/generate.mjs --check
# Stack TLS local con VAPID y un taller con logo: curl -sk -I https://<IP>/sw.js | grep -i cache-control  →  no-cache
# Interruptor del SW: publicar el bloque de deployment-vps.md §10.9, abrir la app instalada y comprobar en DevTools > Application que el SW desaparece
```
