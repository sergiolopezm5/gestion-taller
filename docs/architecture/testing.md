# Testing · estrategia y gates de release

Dueño: agente `qa`. Baseline 2026-11-23.

## Estado actual

- Backend: 164 `*.spec.ts`, ~3.800 casos, en verde y estables desde T-0041 (2026-12-13). Unitarios con Prisma mockeado: estados de OT, work-slots, fichajes, citas, shop-day, motor de capacidad, inspecciones, piezas, import ICS, settings y `RolesGuard`. Algunos son HTTP con supertest y los guards reales, sin BD: aislamiento A/B (`security/tenant-isolation.spec.ts`, `customers`/`vehicles.controller.spec.ts`), push, auth, CORS y PWA pública. Ya no quedan plantillas «should be defined». Ayudas compartidas en `src/testing/` (excluido del build).
- e2e (`test/app.e2e-spec.ts`): scaffold de Nest que espera "Hello World!" → **roto/no útil**.
- Frontend del taller (`apps/frontend`): **Vitest** desde T-0031 (D-209), solo lógica pura (`environment: 'node'`, TZ fija `Europe/Madrid` en `vite.config.ts`): `shared/lib/date-time`, `planning/lib/visits`, `schedule/lib/agenda-items`, `workflow/lib/today-board`. `pnpm test` = `vitest run` + `node --test server.test.cjs`. Desde T-0050 también hay jsdom + Testing Library **por fichero** (`// @vitest-environment jsdom` en la primera línea; el entorno por defecto sigue siendo `node`): `src/test/setup.ts` (cargado siempre, con todo lo de DOM condicionado a `typeof window`) trae jest-dom, `cleanup`, un `matchMedia` controlable (`setMobileViewport(true|false)` alterna móvil <768px / escritorio para `useIsMobile`) y los polyfills que Radix y vaul necesitan (`ResizeObserver`, `PointerEvent`, pointer capture, `getComputedStyle().transform`). Cubierto: cierre seguro de `ResponsiveModal` (Dialog y Drawer) y `AdaptiveDrawer` (`shared/ui/*.test.tsx`). Límites de jsdom: vaul deja el contenido montado tras cerrar (no hay animación), así que «cerrado» = `data-state="closed"` o `onOpenChange(false)`; el arrastre del drawer no se prueba (manual). Sin cubrir: el resto de componentes y hooks.
- Plataforma (`apps/platform-*`, T-0004): `platform-api` con ~31 unitarios, un smoke e2e con Prisma simulado, un test de arranque y una suite de integración con Postgres real (9 ficheros, ~133 casos); `platform-web` con Vitest + Testing Library (primer front con tests). Receta abajo.
- CI: solo el workflow de publicación `.github/workflows/release.yml` (manual, runner self-hosted; `release-chain.md`). No hay CI en cada push ni PR.

## Pirámide objetivo

| Nivel | Herramienta | Qué | Dónde |
|---|---|---|---|
| Unit back | Jest (existente) | `lib/` puro, reglas de servicio con Prisma mock | `src/**/*.spec.ts` |
| Integración back | Jest + supertest + Postgres de test | Endpoint real con guards, DTO y BD: **aislamiento tenant A/B**, roles, validación | `apps/backend/test/*.e2e-spec.ts` |
| Unit front | Vitest (+ Testing Library en `platform-web` y, por fichero con `@vitest-environment jsdom`, en el front del taller) | `shared/lib` (formatters), `shared/ui`, hooks, mapas de estado | `src/**/*.test.ts(x)` |
| E2E | Playwright (a instalar) | Flujos críticos en navegador | `e2e/` raíz |

Flujos críticos E2E (smoke de release): login · crear cita → recepcionar → OT · añadir servicio + pieza · fichar inicio/fin · mover OT en workflow · pedido → albarán → stock · facturar OT · TV por token.

## Reglas

- Bug corregido = test que lo reproduce (falla antes, pasa después).
- Endpoint nuevo/modificado = test de integración con: rol permitido OK, rol no permitido 403, **tenant ajeno 404**, body inválido 400.
- Lógica nueva compleja → en `lib/` puro con unit test.
- Nada de snapshots de UI grandes. Tests en español o inglés, pero consistentes por fichero.
- No mockear Prisma en tests de integración: BD real de test (`DATABASE_URL` de test, `prisma migrate reset --force` al inicio).
- **Sin fechas fijas que caduquen** (T-0041): si el código lee el reloj (`new Date()`, «hoy», «pasado»), el test lo fija con `jest.useFakeTimers({ now, doNotFake: ['nextTick', 'setImmediate'] })` o le pasa `now`. Una fecha literal sin reloj fijo se convierte en «ayer» el día que pasa. Para buscarlas, se pasa la suite con `Date` adelantado (40, 400 y 1100 días) desde un `--setupFiles` temporal.
- **Los tests no dependen del `.env`**: al importar `@prisma/client` se carga `apps/backend/.env` en `process.env`, y `ConfigService.get` antepone `process.env` a lo que llega por `ConfigModule.forRoot({ load })`. Para la `JwtStrategy` real se usa `jwtTestConfigProvider(SECRET)` (stub de `ConfigService`) y `withForeignEnvJwtSecret()`, que pone un secreto ajeno en el entorno para que el test falle si alguien vuelve a leerlo de ahí (`src/testing/jwt-test-config.ts`).
- **Tests HTTP: la app escucha en `127.0.0.1`**: `await app.listen(0, '127.0.0.1')` en lugar de `app.init()`. Con la app sin arrancar, supertest abre un servidor por petición en el comodín `[::]` y conecta a `127.0.0.1`; en macOS, con workers en paralelo, a veces contesta el servidor de otro proceso (404, 401 o 400 que pasan con el spec suelto). El setup `src/testing/listen-on-loopback.ts` (`jest.setupFiles`) hace fallar cualquier `listen` sin host con un mensaje que lo explica.

## Gate de release (`/release-check`)

1. `apps/backend`: `pnpm lint && pnpm build && pnpm test` (+ `pnpm test:e2e` cuando exista suite real). `pnpm lint` solo comprueba y no toca ficheros; para arreglar, `pnpm lint:fix` (D-389).
2. `apps/frontend`: `pnpm lint && pnpm build && pnpm test`.
2b. Plataforma: `apps/platform-api`: `pnpm lint && pnpm build && pnpm test && pnpm test:e2e && pnpm test:e2e:db` (necesita Docker); `apps/platform-web`: `pnpm lint && pnpm build && pnpm test`.
3. `node scripts/docs/generate.mjs --check` y revisar flags nuevos en `_generated/api-endpoints.md`.
4. Migraciones nuevas revisadas (aditivas, probadas sobre copia de producción).
5. Riesgos P0/P1 de `security.md` sin regresión; ninguno nuevo sin aceptar.
6. Smoke manual o Playwright de los flujos críticos.
7. Tag `vX.Y.Z` + notas en `STATUS.md` (despliegue: `deployment-vps.md`).

### Gate de CI del workflow de release frente a `/release-check`

Son dos gates distintos y se complementan (D-082). `/release-check` corre **antes** de mergear y taggear; el workflow corre al **publicar** sobre el tag ya empujado.

| | `/release-check` (humano, en `dev`) | Gate del workflow (`release.yml`, job `gate`) |
|---|---|---|
| Lint y tests unitarios (`pnpm lint`, `pnpm test`) | Sí (backend y frontend) | **No**: la suite del backend está en verde desde T-0041; añadir `pnpm test` al gate queda para otra tarea |
| Auditoría de seguridad del diff, riesgos P0/P1, CHANGELOG | Sí | No (solo comprueba que existe la sección del tag) |
| Build de backend y frontend | Sí (en el host) | Sí, **dentro de `docker build`** (el gate no ejecuta `pnpm install` en el host) |
| `generate.mjs --check` | Sí | Sí |
| Tests de los scripts de release | No | Sí (`node --test scripts/release/*.test.mjs`) |
| Configs del proxy de instancia al día (T-0021) | No | Sí (`caddy-instance-configs.mjs --check`) |
| Imágenes, migración desde N-2 y desde el tag anterior, *smoke* de la instancia | No (solo revisa que las migraciones sean aditivas) | Sí |
| Quién lanza y sobre qué commit (`verify`) | — | Sí: actor y `triggering_actor` = propietario, tag en `main`, sin release ni artefacto OCI previos |
| Daemon de Docker exclusivo del runner | — | Sí (`check-docker-isolation.sh`, en `gate` y `publish`) |

### Tests de la cadena de releases

```bash
node --test scripts/release/*.test.mjs                    # notas del CHANGELOG, release.json, esquema, selección de tags, verificador
bash scripts/production/tests/deploy-build-mode.test.sh   # el modo build de deploy/rollback/backup hace las mismas llamadas que v0.3.2 (docker y git falsos)
bash scripts/production/tests/deploy-image-mode.test.sh   # flags readonly, clave pública fuera del checkout, --verify-only, rollback verifica antes de restaurar
bash scripts/release/build-images.test.sh                 # --iid-dir y BUILD_DATE desde el commit (docker falso)
bash scripts/release/check-docker-isolation.test.sh       # daemon exclusivo del runner (docker y uname falsos)
bash docker/images/env-check.test.sh                      # con imágenes construidas: marcadores CAMBIAR*, compose endurecido
bash docker/images/image-content.test.sh taller-backend:v0.0.0-smoke taller-frontend:v0.0.0-smoke taller-migrate:v0.0.0-smoke
bash docker/images/nginx-routes.test.sh                   # rutas de nginx de taller-frontend
bash scripts/production/tests/proxy-tls.test.sh           # proxy Caddy (T-0021): 4 modos, redirección y excepción TV, cabeceras, HTTP/2, rutas bloqueadas, 16 MiB, CA interna, ACME caído
bash scripts/production/tests/check-tls-prereqs.test.sh   # comprobaciones previas a HTTPS (dig/ss/ip/docker falsos)
node scripts/production/caddy-instance-configs.mjs --check  # el bloque configs del compose de instancia coincide con docker/proxy/caddy/
cd apps/backend && pnpm test -- cors && pnpm test -- trust-proxy   # CORS estricto, 403 sin traza, trust proxy
```

Con el **glob**: `node --test scripts/release/` (directorio) no funciona en Node 24. Pruebas con Docker real, fuera de los tests unitarios: `bash scripts/release/smoke-instance.sh --build`, `bash scripts/release/test-migration-chain.sh --from <tag>` y el ensayo con registro local de `deployment-vps.md` §12.3. Hay que tener `shellcheck` limpio en `scripts/release/*.sh`, `scripts/production/*.sh` y `docker/images/*.sh`.

## Receta: `platform-web` (Vitest + Testing Library)

- **Deps (dev):** `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`. Script `"test": "vitest run"`.
- **`vite.config.ts`:** bloque `test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'], setupFiles: ['./src/test/setup.ts'], restoreMocks: true }`. El entorno jsdom se activa por fichero (`// @vitest-environment jsdom`, D-325). Reutiliza el alias `@`.
- **`src/test/setup.ts`:** importa `@testing-library/jest-dom/vitest`; `afterEach` con `cleanup()` y `sessionStorage.clear()`; polyfill de `window.matchMedia` (jsdom no lo trae y lo usa `useIsMobile`); y un parche de `globalThis.Request` que descarta `init.signal` (el `AbortController` de jsdom no es el de undici y react-router lo pasa al navegar, así que `Request` lanzaría).
- **Mock de red:** `mockApi({ 'POST /auth/login': () => ({ body: {...} }) })` en `src/test/render-app.tsx` sustituye `fetch` por una tabla `"MÉTODO /ruta"`. Una ruta sin mock devuelve 500 con el nombre de la ruta, así que un test falla si la UI llama a algo imprevisto. Limpia con `vi.unstubAllGlobals()` en `afterEach`.
- **`renderApp('/ruta')`:** monta `routes` con `createMemoryRouter`, `QueryClientProvider` (`retry: false`) y el proveedor de alertas; devuelve `router` y `queryClient`.
- **Qué probar:** flujos (login, 2FA, reauth), visibilidad por rol (`/equipo` no se ve a SUPPORT), mensajes de error y `httpRequest` (cabecera `X-Platform-Request` solo en métodos que no son GET). Se consulta por rol y etiqueta accesible, nunca por clases.

## Receta: integración de `platform-api` con Postgres real

Suite en `apps/platform-api/test/db/*.e2e-spec.ts` (supertest sobre el `AppModule` real con `configureApp`, sin mocks de Prisma). `pnpm test:e2e` (sin BD) solo corre `test/*.e2e-spec.ts`: smoke con Prisma simulado y el test de arranque, que compila a un directorio temporal y lanza el proceso para comprobar que sale con código 1 sin `DATABASE_URL`, `TEAM_TOTP_ENCRYPTION_KEY` o `TEAM_SESSION_SECRET` (o con marcadores `CAMBIAR_`).

```bash
cd apps/platform-api
pnpm test:e2e:db                       # levanta postgres:15.5 en 127.0.0.1:55433 (TEST_PG_PORT), corre la suite y lo para
pnpm test:e2e:db auth-totp             # argumentos extra van a jest
TEST_DATABASE_URL=postgresql://postgres:x@localhost:5432/platform_test pnpm test:e2e:db   # BD propia: SE BORRA entera
```

- `test/db/global-setup.ts` hace `prisma migrate reset --force` como dueño, ejecuta `grant-runtime-login.cjs` y deja dos URLs: dueño (para preparar datos e inspeccionar) y `platform_runtime` (con la que corre la API, como en producción). Se niega a borrar una BD que no sea local salvo `TEST_DATABASE_ALLOW_REMOTE=1`.
- Se ejecuta con `--runInBand`: cada fichero levanta su app y limpia con `TRUNCATE` en `beforeEach`. La IP de cada petición se varía con `X-Forwarded-For` (hay `trust proxy`) para no chocar con el rate limit por IP salvo que el test lo busque.
- **Reloj:** `support/clock.ts` falsea solo `Date` (jest fake timers con el resto en real) para probar caducidad de sesión (8 h), reauth (5 min), bloqueos, contraseña temporal (72 h) y ventana TOTP (±1 paso). Los códigos TOTP los calcula `support/totp.ts`, una implementación independiente de RFC 6238 (oráculo).
- supertest no guarda cookies `Secure` sobre http: los helpers pasan la cabecera `Cookie` a mano (`sessionCookie(res)`).
- Hay un test que recorre todas las rutas registradas y falla si una no tiene `@Public` o `@Roles`; añadir una ruta pública obliga a tocar la lista blanca de ese test.
