# T-0011 · Log

**Estado:** hecho · **Cerrada:** 2026-12-04 · **Rama:** `hotfix/T-0011-server-cjs-uri-malformada` → `main` (tag v0.3.3) y `dev`
**Modelo:** opus (orquestador, sin subagentes) · **Esfuerzo:** low

## Qué se hizo
- `apps/frontend/server.cjs`: portado el arreglo de `apps/platform-web/server.cjs`. `decodeURIComponent` en `try/catch` → 400; `\0` → 400; la ruta resuelta tiene que quedar dentro de `dist` (si no, 400); `DIST_DIR` opcional para tests; `listen` solo si es el módulo principal y `module.exports = { server }`. El log sigue diciendo "Frontend server". `node server.cjs` (Dockerfile) arranca igual.
- `apps/frontend/server.test.cjs` (nuevo, `node:test`): levanta el servidor en un `dist` temporal con peticiones de path crudo. Cubre URIs malformadas (`/%E0%A4%A`, `/%`, `/%00`) → 400 y sigue vivo; `..` codificado nunca sirve ficheros de fuera de `dist`; fichero existente con su `Content-Type`, ruta de SPA → `index.html`, POST sin fichero → 404 JSON. Timeout de 2 s por petición para que un servidor caído falle rápido y no cuelgue el test.
- `apps/frontend/package.json`: script `"test": "node --test server.test.cjs"`. Sin dependencias nuevas ni cambios en el lock.
- Docs: SEC-22 cerrado en `security.md`, D-184, changelog v0.3.3.

## Verificación
- Test contra el `server.cjs` original (copia en el scratchpad): falla con `URIError: URI malformed` y "sin respuesta a GET /%E0%A4%A" (reproduce el bug). Con el arreglo: `pnpm test` → 3/3.
- `pnpm build` → OK. `pnpm lint` → 16 problemas, los mismos que en `main` antes del cambio (react-hooks, preexistentes; ESLint solo mira `.ts/.tsx`).
- Manual (`PORT=8099 node server.cjs`) y Docker local (`docker compose up -d --build --no-deps frontend`, :8080): `/%E0%A4%A`, `/%`, `/%00` → 400; `/..%2f..%2fetc/passwd` y `/%2e%2e/%2e%2e/etc/passwd` → 200 con `index.html`; `/` y `/ordenes/1` → 200; el contenedor sigue arriba sin reinicios.
- `node scripts/docs/generate.mjs --check` → al día.

## Decisiones
- D-184: el front del taller prueba `server.cjs` con `node:test` (sin Vitest); si llegan tests de UI, se decide su runner aparte.

## Pendiente (usuario)
- Desplegar v0.3.3 con su tag (incluye v0.3.1 y v0.3.2 si aún no están en el VPS).
