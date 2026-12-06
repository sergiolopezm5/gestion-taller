---
id: T-0043
titulo: Node LTS en todas las imágenes y dependencias al día (SEC-45)
fase: F4-lanzamiento
tipo: chore
feature: F-SAAS
prioridad: P2
estado: preparado
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: chore/T-0043-node-lts-dependencias
depende_de: [T-0041]
---

# T-0043 · Node LTS y dependencias al día

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0043`.
¿Por qué esta configuración? Toca todas las imágenes, la cadena de releases y dependencias con avisos fijados (SEC-36, SEC-38): hay que planificar y probar el despliegue.

## Objetivo

Todas las imágenes usan Node 20, sin soporte desde el 30-04-2026 (SEC-45, D-307). Subir a Node LTS fijado por digest y, en la misma tarea, cerrar la deuda de dependencias anotada en E-04: los 4 avisos moderate de `pnpm audit --prod` (p. ej. `fflate` vía `@nestjs/common` → `file-type`), los `overrides` de D-299 y `react-router` ≥ 7.18.3 (D-305).

## Contexto mínimo (leer solo esto)

- `docs/architecture/security.md` filas SEC-36, SEC-38, SEC-45; `docs/decisions/LOG.md` D-299, D-301, D-305, D-307.
- Dockerfiles: `apps/backend/Dockerfile`, `apps/frontend/Dockerfile`, `apps/platform-api/Dockerfile`, `apps/platform-web/Dockerfile`, `docker/images/{backend,frontend,migrate}.Dockerfile` (estos tres por digest). `.nvmrc` (20.19.6).
- `docs/architecture/release-chain.md` §Versiones de las herramientas del runner (Node 20 en el runner).
- `apps/backend/pnpm-workspace.yaml` — `overrides` de D-299.
- `apps/backend/src/push/push-sender.service.ts:21,130` — `PUSH_AGENT`: con Node ≥ 22.21 existe `NODE_USE_ENV_PROXY`, ya cubierto por D-301; mantenerlo.
- `sharp` y `web-push` van fijados: si se suben, revisar SEC-36 y SEC-38.

## Requisitos / criterios de aceptación

- [ ] Node 22 o 24 LTS (decidir) en todos los Dockerfiles, por digest donde ya había digest, en `.nvmrc`, en `release-chain.md` y en `engines` si aplica.
- [ ] `pnpm audit --prod` en backend y frontend: 0 high/critical y los moderate actuales resueltos, o aceptados con su porqué en `LOG.md` si el arreglo exige Nest 11 / express 5 y no cabe aquí (en ese caso, proponer la tarea).
- [ ] `overrides` de D-299 revisados: se quitan los que la versión nueva ya resuelve.
- [ ] `react-router` ≥ 7.18.3; `safeInternalPath` y la vuelta tras el login siguen pasando sus tests.
- [ ] `grep -rn "NODE_TLS_REJECT_UNAUTHORIZED\|NODE_USE_ENV_PROXY\|use-env-proxy" docker-compose*.yml apps/*/Dockerfile docker/images .env*.example` sin resultados.
- [ ] Imágenes construidas en local (`scripts/release/build-images.sh` o `docker-compose build`) y stack levantado: login, OT, subida de logo (sharp) y prueba de aviso push.
- [ ] Tests: lint, build y tests de las cuatro apps en verde; `scripts/release/*.test.*` en verde.
- [ ] Docs: SEC-45 cerrado; decisiones en `LOG.md`.
- [ ] Changelog (Seguridad): «Servidor actualizado a una versión de Node con soporte y dependencias al día.»

## Fuera de alcance

- Migrar a NestJS 11, Prisma 6 o React 20 salvo que sea imprescindible para un aviso; si lo es, proponer tarea aparte.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Node 22 o Node 24 (24 tiene soporte más largo; comprobar `sharp`, Prisma 5 y `web-push`).
- El runner de releases también sube de Node: ¿lo actualiza el usuario a mano en la misma release?

## Plan sugerido por agente

1. **backend**: Node, dependencias y overrides del backend y la plataforma.
2. **frontend**: `react-router` y Node del front.
3. **qa**: imágenes, stack en Docker y regresión.
4. **security**: revisión del audit, de los digests y de SEC-36/SEC-38.

## Verificación

```bash
cd apps/backend && pnpm audit --prod && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm audit --prod && pnpm lint && pnpm build && pnpm test
cd ../.. && grep -hn "^FROM" apps/*/Dockerfile docker/images/*.Dockerfile
docker-compose up --build
```
