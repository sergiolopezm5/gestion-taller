# T-0041 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-13 · iteración 1 · Opus 5.5 / sesión principal sin subagentes

**Resultado:** `pnpm test` del backend en verde (164 suites, 3788 tests). Solo cambian tests y docs; nada de producción.

**Causas**
- **Aislamiento (401 en todo):** fallo del test, no de auth. Al importar `PrismaService` se carga `@prisma/client`, que mete `apps/backend/.env` en `process.env`. `ConfigService.get` (`@nestjs/config` 3.2.3) antepone `process.env` a `load`, así que `JwtStrategy` validaba con el secreto del `.env` y el test firmaba con `SECRET`. Prueba: con `JWT_SECRET=test-secret-isolation` pasan los 16 casos. Sin `.env` (CI) pasaba. En producción `AuthModule` y `JwtStrategy` leen el mismo `ConfigService`: no hay hotfix.
- **Capacidad:** `getDayPlan` lee `new Date()` y `DATE = '2026-11-23'` ya es pasado. La suite entera con el reloj adelantado 40, 400 y 1100 días (`--setupFiles` temporal) no encuentra más bombas. `dashboard.day-only` y `shop-day.day-only` salen como falsos positivos del diagnóstico: ya fijan el reloj, y el fallo es `Any<ClockDate>` contra el `Date` falso.
- **Intermitencia (push-http, auth.controller, public-pwa):** supertest con la app sin arrancar abre un servidor por petición con `listen(0)` en el comodín `[::]` y conecta a `127.0.0.1`. En macOS, con workers en paralelo, a veces contesta otro proceso. Reproducido fuera de Jest (9 procesos, 13.500 peticiones): 10–40 respuestas ajenas con el comodín y 0 en `127.0.0.1`. No se puede forzar el host en un parche global: con host, `listen` es asíncrono y supertest lee `address()` al momento.
- **Clientes y vehículos:** las 4 plantillas «should be defined» no tenían `PrismaService` y ningún otro spec los cubría, así que se sustituyen, no se borran.

**Cambios**
- `src/testing/` (excluido del build): `listen-on-loopback.ts` (en `jest.setupFiles`, falla en voz alta ante un `listen` sin host), `jwt-test-config.ts` (stub de `ConfigService` + `withForeignEnvJwtSecret`) y `fake-customers-vehicles-prisma.ts`. Specs propios.
- Los 10 specs HTTP pasan a `await app.listen(0, '127.0.0.1')` en lugar de `init()`.
- `tenant-isolation.spec.ts` usa el stub y pone un `JWT_SECRET` ajeno en el entorno: con el montaje antiguo fallan los 16 casos aunque no haya `.env`.
- `capacity.service.spec.ts`: `useFakeTimers({ now: 20-nov })` en `getDayPlan`.
- `customers`/`vehicles` `.service.spec` (Prisma simulado con dos talleres) y `.controller.spec` (HTTP con los guards reales): listado con el tenant del JWT, id ajeno 404, `tenantId` del body o la query ignorado, 403 por rol, 400 en body inválido y 409 al borrar un vehículo con OT.
- Docs: `testing.md` (estado, tres reglas nuevas y fila del gate de CI) y `security.md` SEC-12 → parcial.

**Verificación**
- Comando del prompt: 24 suites / 362 tests ✅ · `--runInBand` 164/164 ✅ · `pnpm lint` ✅ · `pnpm build` ✅ (sin `dist/src/testing`).
- Pasadas completas en paralelo tras el cambio: 50 de 51 en verde, las últimas 41 seguidas. La que falló fue con `--silent` y no quedó el mensaje. Antes del cambio fallaba una suite intermitente en ~1 de cada 3 pasadas.
- Una vez, con el reloj adelantado, falló `safe-file-interceptor.spec` (unitario puro, sin red ni reloj), y no se repitió en dos pasadas más. Causa sin identificar; se vigila.

**Pendiente / riesgos**
- Añadir `pnpm test` al job `gate` de `release.yml` (otra tarea).
- `apps/backend/src/customers/Untitled`: fichero suelto del MVP, sin tocar.
- Cualquier otro test puede depender del `.env` sin saberlo (Prisma lo carga siempre). No consta ninguno.

**Cierre:** hecho · aprobado por el usuario el 2026-12-13 · modelo Opus 5.5, esfuerzo high, sin subagentes salvo docs-keeper
