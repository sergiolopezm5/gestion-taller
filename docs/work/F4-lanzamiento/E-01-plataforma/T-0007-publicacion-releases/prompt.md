---
id: T-0007
titulo: "Cadena de releases: imágenes firmadas, release.json y compose de instancia"
fase: F4-lanzamiento
tipo: chore
feature: F-PLATFORM
prioridad: P1
estado: preparado
creado: 2026-11-25
afinado: 2026-11-28
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security]
rama: feat/T-0007-publicacion-releases
depende_de: [T-0004]
---

# T-0007 · Cadena de releases: imágenes firmadas, release.json y compose de instancia

> Es la parte **a** de la antigua T-0007 (D-078). El catálogo de versiones dentro de la plataforma (modelo `Release`, importación, verificación, retirada, `/versiones` y "sin soporte") es **T-0015**.

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0007`.
¿Por qué esta configuración? Es la cadena de suministro de todo lo que se instalará en los clientes (SEC-19, P1): firma, aprobación humana y permisos del CI. No hay CI hoy, así que se diseña desde cero. Modo `plan` para aprobar el flujo antes de escribir; `security` revisa al final (obligatorio).

## Objetivo

Que **publicar una versión sea empujar un tag** y que el resultado sea instalable sin el código fuente:

1. Un tag `vX.Y.Z` en `main`, **tras una aprobación manual tuya**, construye tres imágenes (`taller-backend`, `taller-frontend`, `taller-migrate`), las **firma con cosign** y las sube a **GHCR privado**.
2. Publica un `release.json` **firmado** (versión, digests, `contractVersion`, `minFromVersion`, claves revocadas y las notas de `CHANGELOG.md` sin la sección Interno).
3. Existe un `docker-compose.instance.yml` que arranca la app **solo con imágenes** (sin carpeta del repo), con el que se instalarán las dedicadas y el VPS SaaS más adelante.
4. `deploy.sh --image-tag` permite al VPS SaaS desplegar por imagen, conservando el build local como respaldo.

No cambia lo que corre hoy en producción: `docker-compose.prod.yml` y el despliegue por tag siguen igual hasta que tú decidas pasar a imágenes. El **updater** (cuarta imagen, `taller-updater`) llega con T-0009a: el workflow queda preparado para añadirla sin rehacerlo.

Referencias: [ADR 0004](../../../../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) §3 y §4, D-023, D-024, D-037, SEC-17 y SEC-19 en `docs/architecture/security.md`.

## Estado de partida (lo que hay y lo que no)

- **No existe `.github/`**: no hay CI ni workflows. Tampoco hay `.dockerignore` en el repo (compruébalo antes de construir con contexto raíz).
- Los Dockerfiles actuales (`apps/backend/Dockerfile`, `apps/frontend/Dockerfile`) son de **desarrollo y del despliegue por build en el servidor**: usan `node:20-bookworm` completo, ejecutan como root y el del backend migra al arrancar (`CMD` con `prisma migrate deploy`). **No se tocan**: las imágenes de release usan Dockerfiles nuevos.
- El frontend de producción hoy lo sirve `server.cjs` (Node) detrás del contenedor `proxy` (nginx, `docker/proxy/nginx.prod.conf`), que se monta como fichero del repo. La imagen de release debe **llevar el nginx dentro** para que el compose de instancia no dependa de ficheros del repo.
- `GET /health` del backend devuelve solo `{ status: 'ok' }` (`apps/backend/src/app.controller.ts:13`): el updater (T-0009a) necesita ver **la versión que corre**.
- Tags actuales `v0.1.0`…`v0.3.2`; versiones de `package.json` sin mantener (`0.0.1`/`0.0.0`). La fuente de la versión es **el tag**.
- `CHANGELOG.md` ya tiene el formato de las notas: `## vX.Y.Z · fecha`, secciones Novedades/Mejoras/Correcciones/Seguridad/Interno y líneas `- AAAA-MM-DD · T-NNNN · F-XXX · texto`.
- `contracts/platform/keyring.json` (T-0012) es el llavero público de la plataforma; las claves con estado `revoked` deben viajar en `release.json`.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0004-plataforma-contrato-licencias-actualizaciones.md` §4 (Releases), §3 (updater: lo que necesita de las imágenes y del manifiesto) y §5 (clave de firma de la plataforma ≠ clave de cosign)
- `docs/architecture/security.md` — SEC-17 (token GHCR), SEC-19 (cadena CI) y D-037 en `docs/decisions/LOG.md`
- `docs/git-workflow.md` y `.claude/skills/release-check/SKILL.md` — flujo de release actual (`/release-check` → merge a `main` → tag) que el workflow continúa
- `docker-compose.prod.yml` (variables `x-backend-env` en las líneas 1-13) y `.env.prod.example` — entorno del backend que el compose de instancia replica
- `docker/proxy/nginx.prod.conf` — la configuración de nginx de partida (límite de cuerpo 16 MB, `/api/` → backend)
- `apps/backend/Dockerfile`, `apps/frontend/Dockerfile`, `apps/frontend/server.cjs` — Dockerfiles actuales y servidor estático
- `scripts/production/{deploy,rollback,backup-db,lib}.sh` — `compose()` y `wait_for_container_health` en `lib.sh:55-70`; el flujo de `deploy.sh` (líneas 40-70) es el que gana `--image-tag`
- `contracts/platform/keyring.json` y `docs/architecture/platform-contract.md` — claves revocadas
- `CHANGELOG.md` (cabecera con el formato) y `apps/backend/prisma/migrations/` (54 migraciones)

## Requisitos / criterios de aceptación

### Imágenes (Dockerfiles nuevos en `docker/images/`, contexto = raíz del repo)

- [ ] `taller-backend`: multi-etapa, `node:20-bookworm-slim`, solo dependencias de producción, Prisma Client generado, `USER node`, **sin** migrar al arrancar, `CMD ["node","dist/src/main.js"]`. Recibe `ARG APP_VERSION` → `ENV APP_VERSION` y las etiquetas OCI (`org.opencontainers.image.version`, `.revision`, `.source`, `.created`)
- [ ] `taller-frontend`: construye `apps/frontend` y sirve el `dist` con **nginx dentro** (`nginx:1.27-alpine`, sin root si es viable), con `/api/` → `backend:3000`, `client_max_body_size 16m`, fallback SPA y las mismas cabeceras de proxy que `nginx.prod.conf`. **`location /api/internal/` y `location = /api/health` devuelven 404** (D-039; evita publicar la versión por fuera). `VITE_API_BASE_URL` = `/api` fijo
- [ ] `taller-migrate`: CLI de Prisma + `schema.prisma` + migraciones, `CMD ["pnpm","exec","prisma","migrate","deploy"]`. Una migración que falla sale con código ≠ 0
- [ ] `.dockerignore` en la raíz (o por Dockerfile) que excluye `node_modules`, `dist`, `.env*`, `.git`, `backups`, `legacy`, `.pnpm-store` y `docs`: **ningún secreto ni `.env` puede acabar en una imagen** (test: se construye y se comprueba con `docker run … ls`/`find` que no hay `.env*`)
- [ ] `GET /health` del backend devuelve `{ status: 'ok', version: <APP_VERSION o 'dev'> }`; el `healthcheck` de las imágenes sigue pasando. Test unitario del controlador (cambio **mínimo** en `apps/backend`, sin tocar nada más)
- [ ] Cada imagen se referencia **por digest** en `release.json` y en el compose; los tags (`vX.Y.Z`) son solo comodidad humana

### Workflow de release (`.github/workflows/release.yml`)

- [ ] Se dispara solo con `push` de tags `v*`. Primer job `verify`, sin secretos: el tag cumple `^v\d+\.\d+\.\d+$`, **el commit está en `main`** (`git merge-base --is-ancestor`) y existe su sección `## vX.Y.Z` en `CHANGELOG.md`; si no, falla
- [ ] **Gate de CI** antes de firmar: `pnpm build` del backend y del frontend, `node scripts/docs/generate.mjs --check`, la **prueba de migraciones desde N-2** (abajo) y el *smoke* de las imágenes (abajo). Los tests unitarios completos siguen siendo cosa de `/release-check` (hay 5 suites preexistentes rotas en el backend: anotarlo en el workflow como motivo)
- [ ] Job `publish` con **`environment: release`** (aprobación obligatoria del usuario, restringido a tags `v*`): construye, hace push a GHCR, **firma cada imagen por digest con cosign** (clave en el secreto del Environment) y genera y firma `release.json` con `cosign sign-blob` (firma adjunta como `release.json.sig`). Publica ambos como assets de una **GitHub Release** con las notas
- [ ] Permisos mínimos por job (`permissions:` explícitos, por defecto solo `contents: read`; `packages: write` y `contents: write` solo en `publish`), **actions fijadas por SHA completo** con el tag en un comentario, **sin `pull_request_target`**, sin `secrets: inherit`, sin ejecutar nada procedente de ramas de PR. `concurrency` por tag para que no haya dos publicaciones a la vez
- [ ] El propietario del registro sale de `github.repository_owner` (sin literales en el repo, principio 3); la imagen es `ghcr.io/<owner>/taller-*`. `release.json` lo incluye en `registry` para que la plataforma y el updater lo **fijen**
- [ ] Un fallo a mitad (imágenes subidas, firma que falla) **no deja una release publicada**: la GitHub Release se crea al final y como último paso; hay un job de limpieza o una nota de cómo reintentar con el mismo tag

### `release.json` y notas

- [ ] Esquema en `contracts/platform/release/release.schema.json` y ejemplo en `contracts/platform/release/release.example.json`: `schemaVersion`, `version`, `date`, `registry`, `images` (`backend`, `frontend`, `migrate`, `updater` **opcional** hasta T-0009a; cada una `{ repository, digest }`), `contractVersion`, `minFromVersion`, `revokedKeys` (kids con estado `revoked` en `keyring.json`) y `notes` (`novedades`, `mejoras`, `correcciones`, `seguridad`: listas de textos)
- [ ] `scripts/release/changelog-notes.mjs`: extrae la sección de la versión, **excluye `Interno`**, quita el prefijo `fecha · T-NNNN · F-XXX ·` y deja solo el texto; falla si la sección no existe o está vacía. Con tests (`node --test`) incluidos casos de sección ausente, solo `Interno`, texto con `·` dentro y caracteres raros
- [ ] `scripts/release/release-meta.json` (versionado, revisado con la tarea) con `minFromVersion` y `contractVersion` de la serie; el workflow falla si `minFromVersion` > la versión o no es semver. Documentado cómo se actualiza
- [ ] `scripts/release/verify-release.sh <release.json> <sig> <clave-pública>`: verifica la firma y el esquema sin depender del CI; es lo que usará T-0015 como referencia de formato
- [ ] El workflow **rechaza** reutilizar un tag ya publicado (la release existe) en vez de sobrescribirla

### Prueba de migraciones y *smoke* de imágenes

- [ ] `scripts/release/test-migration-chain.sh --from <tag>`: levanta un Postgres limpio, aplica `prisma migrate deploy` con las migraciones del tag origen, luego con las de la versión actual y comprueba que termina sin error y que `prisma migrate status` queda al día. El workflow la ejecuta desde **N-2** (la última versión de la serie minor − 2; si no existe, desde el tag más antiguo disponible) y desde el tag anterior
- [ ] *Smoke*: se construyen las imágenes en local, se levanta `docker-compose.instance.yml` con un entorno desechable, el backend queda `healthy`, `GET /` por el frontend responde 200, `GET /api/health` y `GET /api/internal/x` desde fuera responden 404 y el `/health` interno informa la `APP_VERSION` construida. Se reutiliza en CI y a mano

### Compose de instancia

- [ ] `docker-compose.instance.yml` **sin ningún `build:` ni ruta del repo**: `postgres` (versión fijada), `migrate` (`taller-migrate`, `restart: "no"`), `backend` y `frontend` (nginx), con healthchecks y `depends_on` correctos. Las imágenes vienen de variables (`TALLER_BACKEND_IMAGE`, `TALLER_FRONTEND_IMAGE`, `TALLER_MIGRATE_IMAGE`, `repo@sha256:…`), obligatorias y sin valor por defecto que funcione
- [ ] `.env.instance.example` con **solo marcadores `CAMBIAR_*`** (sin secretos válidos), con las mismas variables del backend que `docker-compose.prod.yml` (JWT, CORS, claves opcionales) más `HTTP_PORT`; `docker compose --env-file .env.instance.example config` pasa **solo** cuando se sustituyen los marcadores y falla con un mensaje claro si queda alguno (reutiliza el criterio de rechazo de marcadores de la plataforma)
- [ ] Nada de dominios ni URLs en el compose ni en las imágenes (principio 3). TLS y dominio quedan fuera: lo resuelve el instalador (F4.3)
- [ ] Reservado, sin implementar: hueco comentado para el servicio `updater` y su proxy de socket (T-0009a)

### Despliegue del VPS SaaS por imagen (respaldo local intacto)

- [ ] `scripts/production/deploy.sh --image-tag vX.Y.Z`: `docker login` a GHCR con un token de **solo lectura** leído de un fichero (no por argumento), `docker pull` por tag → resuelve y registra el digest, **verifica la firma cosign de cada imagen y de `release.json` con la clave pública** (sin firma válida, aborta), escribe el `.env.images` del despliegue y levanta con `docker-compose.instance.yml`. Sin `--image-tag`, el comportamiento actual por build **no cambia** (test: salida de `--help` y el flujo de `deploy.sh` sin flag idénticos)
- [ ] `scripts/production/rollback.sh --image-tag vX.Y.Z` y la guía: volver a una imagen anterior (con o sin restaurar la BD), sin alterar el rollback por `--ref`
- [ ] `docs/deployment-vps.md`: sección "Despliegue por imagen" con la **migración del VPS actual de build a imágenes probada primero en local** (D-050/spec), los pasos manuales (crear el repositorio de imágenes, la cuenta de máquina de solo lectura, el token y la clave pública de cosign en el VPS) y el cómo volver al build si algo falla
- [ ] `shellcheck` limpio en los scripts nuevos y tocados (si no está instalado, se anota y se revisa a mano)

### Seguridad de la cadena (checklist para `security`)

- [ ] **Pasos manuales del usuario**, documentados en `docs/architecture/release-chain.md` (nuevo) con comandos exactos: crear el par de claves cosign (`cosign generate-key-pair`; la privada solo en el Environment `release`, la pública en el repo y en el VPS), crear el Environment `release` con revisores obligatorios y restricción a tags `v*`, el *ruleset* de tags `v*` (solo crear con aprobación, sin borrar ni reescribir), 2FA en las cuentas con escritura, deploy key de solo lectura en el VPS, cuenta de máquina de GHCR con `read:packages`. El workflow no se puede ejecutar de verdad hasta hacerlos: la tarea lo deja claro
- [ ] Una **clave de pruebas** de cosign (`TEST ONLY`, en `contracts/platform/release/test-keys/`) para los tests; el verificador y el script de despliegue la **rechazan** salvo con un flag explícito de pruebas (mismo patrón que D-067)
- [ ] Ningún secreto en logs del workflow (enmascarado), ni en `release.json`, ni en las capas de las imágenes
- [ ] SEC-17 y SEC-19 actualizados en `security.md`: qué queda cerrado por diseño y qué depende de los pasos manuales (se queda **abierto hasta que se hagan**)

### Docs y changelog

- [ ] `docs/architecture/release-chain.md` (flujo completo, pasos manuales, cómo reintentar, cómo retirar una versión mala), `docs/architecture/deployment-models.md` (imágenes en registro: ya existen) y `docs/architecture/testing.md` (gate de CI frente a `/release-check`); `.claude/skills/release-check/SKILL.md` solo con una línea que apunte al nuevo flujo
- [ ] `docs/product/features.md` (F-PLATFORM: cadena de releases) y `node scripts/docs/generate.mjs --check` pasa
- [ ] Changelog (Interno): "Las releases se publican por tag con imágenes firmadas y un manifiesto de versión (cadena de releases)"

## Fuera de alcance

- **Catálogo en la plataforma** (modelo `Release`, importar o sincronizar `release.json`, retirar versiones, `/versiones`, "sin soporte"): **T-0015**
- El **updater** y su imagen (T-0009a), la entrega del token de GHCR a las instancias por el estado deseado (`registryToken`, T-0009/T-0010) y las órdenes de actualizar
- Cambiar producción de build a imágenes: se entrega el mecanismo y la guía, pero **el cambio lo haces tú** tras probarlo en local
- Instalador de dedicadas, TLS y dominio (F4.3), y mudar la plataforma a otro VPS
- Reformar los Dockerfiles de desarrollo o `docker-compose.prod.yml`, y arreglar las suites rotas del backend
- Cualquier cambio en `apps/platform-*` o en `apps/frontend`; en `apps/backend` solo el `/health`

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **Nginx dentro de `taller-frontend` (por defecto)** frente a una cuarta imagen `taller-proxy`. Lo primero sigue el ADR 0004 §4 (tres imágenes + updater) y simplifica el compose; implica que el contenedor `frontend` publica el puerto de entrada
2. **Visibilidad de `/health`:** por defecto el nginx de la imagen **oculta `/api/health`** y la versión solo la ve quien llega por la red interna. Alternativa: dejarlo público como hoy. Lo decide el usuario si quiere monitorización externa sin túnel
3. **Registro:** GHCR privado (D-024). Si el repositorio es privado y el plan de GitHub tiene límites de almacenamiento o de minutos de Actions, valorarlo antes del primer tag
4. **Qué ejecuta la CI:** por defecto solo *builds*, migración N-2 y *smoke* (los tests unitarios siguen en `/release-check`). Alternativa: exigir también `pnpm test` cuando se arreglen las 5 suites rotas
5. **Notas de la release:** se publican tal cual del CHANGELOG. Si el equipo quiere un texto distinto para los clientes, habría que añadir una sección "Notas para el cliente" (no se hace aquí)

## Plan sugerido por agente

1. **backend** (infra): Dockerfiles de release, `.dockerignore`, nginx, `docker-compose.instance.yml`, `.env.instance.example`, `/health` con versión y su test, `deploy.sh`/`rollback.sh --image-tag`
2. **backend** (CI): workflow, scripts de `scripts/release/` (notas, meta, verificación, migración N-2, *smoke*), esquema y ejemplo de `release.json`, clave de pruebas
3. **qa**: tests de `changelog-notes.mjs`, validación de `release.json` contra su esquema, `--help` y `--dry-run` de los scripts, y la ejecución **real** de la prueba de migración y del *smoke* en local con Docker
4. **security** (solo lectura, obligatorio): el workflow completo (permisos, SHA de actions, ramas, secretos, aprobación), el verificador de firmas, el contenido de las imágenes (sin secretos, sin root) y el despliegue por imagen; P1/P2 se corrigen antes de cerrar
5. **backend**: `release-chain.md`, `deployment-vps.md`, `security.md` (SEC-17/19), guía de pasos manuales

## Verificación

```bash
# Imágenes y compose en local (sin registro)
docker build -f docker/images/backend.Dockerfile  --build-arg APP_VERSION=0.0.0-test -t taller-backend:test  .
docker build -f docker/images/frontend.Dockerfile -t taller-frontend:test .
docker build -f docker/images/migrate.Dockerfile  -t taller-migrate:test  .
bash scripts/release/smoke-instance.sh            # compose de instancia: healthy, GET / 200, /api/health y /api/internal 404, versión informada
bash scripts/release/test-migration-chain.sh --from v0.3.0
# Scripts y notas
node --test scripts/release/
node scripts/release/changelog-notes.mjs --version v0.3.2 | head
bash scripts/release/verify-release.sh contracts/platform/release/release.example.json contracts/platform/release/release.example.json.sig contracts/platform/release/test-keys/cosign-test.pub --allow-test-key
shellcheck scripts/release/*.sh scripts/production/*.sh
# Backend y docs
cd apps/backend && pnpm build && pnpm test -- app.controller
node scripts/docs/generate.mjs --check
# Compose de instancia
docker compose -f docker-compose.instance.yml --env-file .env.instance.example config   # debe fallar por los marcadores CAMBIAR_*
git status --short   # sin cambios en apps/platform-* ni apps/frontend; ningún .env ni clave privada en el árbol
# El workflow real solo se prueba tras los pasos manuales de docs/architecture/release-chain.md (tag de prueba en un fork o repositorio de ensayo)
```
