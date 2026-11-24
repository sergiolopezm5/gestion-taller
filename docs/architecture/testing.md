# Testing · estrategia y gates de release

Dueño: agente `qa`. Baseline 2026-11-23.

## Estado actual

- Backend: 48 `*.spec.ts`, ~254 casos, unitarios con Prisma mockeado. Cubren lógica de negocio (estados de OT, work-slots, fichajes, citas, shop-day, motor de capacidad, inspecciones, piezas, import ICS, settings, `RolesGuard`). 9 son el scaffold "should be defined".
- e2e (`test/app.e2e-spec.ts`): scaffold de Nest que espera "Hello World!" → **roto/no útil**.
- Frontend: **sin tests ni runner**.
- Sin CI (no hay `.github/`).

## Pirámide objetivo

| Nivel | Herramienta | Qué | Dónde |
|---|---|---|---|
| Unit back | Jest (existente) | `lib/` puro, reglas de servicio con Prisma mock | `src/**/*.spec.ts` |
| Integración back | Jest + supertest + Postgres de test | Endpoint real con guards, DTO y BD: **aislamiento tenant A/B**, roles, validación | `apps/backend/test/*.e2e-spec.ts` |
| Unit front | Vitest + Testing Library (a instalar) | `shared/lib` (formatters), `shared/ui`, hooks, mapas de estado | `src/**/*.test.ts(x)` |
| E2E | Playwright (a instalar) | Flujos críticos en navegador | `e2e/` raíz |

Flujos críticos E2E (smoke de release): login · crear cita → recepcionar → OT · añadir servicio + pieza · fichar inicio/fin · mover OT en workflow · pedido → albarán → stock · facturar OT · TV por token.

## Reglas

- Bug corregido = test que lo reproduce (falla antes, pasa después).
- Endpoint nuevo/modificado = test de integración con: rol permitido OK, rol no permitido 403, **tenant ajeno 404**, body inválido 400.
- Lógica nueva compleja → en `lib/` puro con unit test.
- Nada de snapshots de UI grandes. Tests en español o inglés, pero consistentes por fichero.
- No mockear Prisma en tests de integración: BD real de test (`DATABASE_URL` de test, `prisma migrate reset --force` al inicio).

## Gate de release (`/release-check`)

1. `apps/backend`: `pnpm lint && pnpm build && pnpm test` (+ `pnpm test:e2e` cuando exista suite real).
2. `apps/frontend`: `pnpm lint && pnpm build` (+ `pnpm test` cuando exista).
3. `node scripts/docs/generate.mjs --check` y revisar flags nuevos en `_generated/api-endpoints.md`.
4. Migraciones nuevas revisadas (aditivas, probadas sobre copia de producción).
5. Riesgos P0/P1 de `security.md` sin regresión; ninguno nuevo sin aceptar.
6. Smoke manual o Playwright de los flujos críticos.
7. Tag `vX.Y.Z` + notas en `STATUS.md` (despliegue: `deployment-vps.md`).
