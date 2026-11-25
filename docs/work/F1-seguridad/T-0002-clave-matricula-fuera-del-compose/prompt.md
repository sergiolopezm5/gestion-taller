---
id: T-0002
titulo: Sacar la clave de la API de matrículas del docker-compose (SEC-13)
fase: F1-seguridad
tipo: security
feature: F-PLATE
prioridad: P1
estado: preparado
creado: 2026-11-25
epica: —
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: []
rama: hotfix/T-0002-clave-matricula-fuera-del-compose   # desde main: afecta a producción (despliegue v0.3.2)
depende_de: []
---

# T-0002 · Sacar la clave de la API de matrículas del docker-compose (SEC-13)

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo y escribe `/ejecutar T-0002`.
¿Por qué esta configuración? Son cambios de configuración y docs en 4 ficheros, una sola capa y sin lógica nueva: no hace falta subagente. Va como hotfix porque produce un tag desplegable (v0.3.2).

## Objetivo

La clave real de RapidAPI (`PLATE_LOOKUP_API_KEY`) está escrita en `docker-compose.yml` y en el historial de git (commit `a043194`). Además, `docker-compose.prod.yml` no pasa al backend ni `PLATE_LOOKUP_PROVIDER` ni `PLATE_LOOKUP_API_KEY`, así que la consulta de matrícula **no funciona hoy en producción** aunque el taller la tenga activada.

Al terminar:
- Ninguna clave real queda en ficheros versionados.
- Dev y prod leen la clave del entorno (`.env` / `.env.prod`), opcional: sin ella, la función queda desactivada sin fallar (`vehicles.service.ts:159-162` ya devuelve `null`).

## Qué hace el usuario (los agentes no lo hacen)

1. **Rotar la clave en RapidAPI** (My Apps → Authorization) y desactivar la antigua `5f426b29…`. Es lo que la invalida; no se reescribe el historial de git (rompería los tags v0.1.0–v0.3.x y el clon del VPS).
2. Poner la clave nueva en `.env` (local) y en el `.env.prod` del VPS, con `PLATE_LOOKUP_PROVIDER=rapidapi`.

## Contexto mínimo (leer solo esto)

- `docker-compose.yml:28-29`: provider y clave en claro (dev).
- `docker-compose.prod.yml:1-9`: bloque `x-backend-env` al que faltan las dos variables.
- `.env.prod.example`: documentar las variables.
- `apps/backend/src/vehicles/vehicles.service.ts:159-162`: comportamiento sin variables (solo leer, no tocar).
- `docs/architecture/security.md` SEC-13 · `docs/deployment-vps.md` §3 (variables de producción).

## Requisitos / criterios de aceptación

- [ ] `docker-compose.yml`: `PLATE_LOOKUP_PROVIDER: ${PLATE_LOOKUP_PROVIDER:-}` y `PLATE_LOOKUP_API_KEY: ${PLATE_LOOKUP_API_KEY:-}`. `grep -rn "5f426b29" .` no devuelve nada en ficheros versionados.
- [ ] `docker-compose.prod.yml`: las mismas dos variables, opcionales, en `x-backend-env` (llegan a `migrate` y `backend`).
- [ ] `.env.prod.example`: bloque comentado con ambas variables y una nota ("opcional; sin ellas la búsqueda de matrícula queda desactivada").
- [ ] `docker compose --env-file .env.prod.example -f docker-compose.prod.yml config` valida y muestra las variables vacías sin error.
- [ ] Con el `.env` local sin la variable, el backend arranca igual (la función devuelve `null`).
- [ ] Docs: SEC-13 → "cerrado (T-0002); pendiente que el usuario rote la clave" en `security.md`; `deployment-vps.md` §3 menciona las dos variables y que la búsqueda de matrícula necesita la clave en `.env.prod`; fila F-PLATE de `features.md` si procede; quitar el punto 3 de "Siguiente" en `STATUS.md`.
- [ ] Changelog (Correcciones): "La búsqueda automática de matrícula vuelve a funcionar en producción: la clave del proveedor se configura en el entorno del servidor."
- [ ] Decisión D-NNN en `decisions/LOG.md`: no se reescribe el historial de git; la clave se rota (el repo es privado, la rotación basta).

## Fuera de alcance

- Reescribir el historial (`git filter-repo`, force-push).
- Rotar la clave: lo hace el usuario en RapidAPI.
- Cambiar `vehicles.service.ts` o la lógica de `lookupPlate`.
- Otros secretos del compose de desarrollo (`JWT_SECRET: dev-secret-change-me` es un valor de desarrollo conocido).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna (el usuario ya decidió: el repo es privado, basta con rotar la clave)

## Plan sugerido

1. **Orquestador** (sin subagentes): rama `hotfix/T-0002-…` desde `main`; editar los tres ficheros; validar el compose; docs, log, decisiones y changelog; al cerrar, tag `v0.3.2`.
2. Al aprobar, recordar al usuario los dos pasos manuales (rotar y poner la clave en el VPS) y que el despliegue de v0.3.2 es suyo.

## Verificación

```bash
grep -rn "5f426b29" . --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist || echo "sin restos"
docker compose --env-file .env.prod.example -f docker-compose.prod.yml config > /dev/null && echo "prod OK"
docker compose config > /dev/null && echo "dev OK"
node scripts/docs/generate.mjs --check
```
