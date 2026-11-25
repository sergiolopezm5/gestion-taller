# T-0002 · Log

**Estado:** hecho · **Cerrada:** 2026-11-25 · **Rama:** `hotfix/T-0002-clave-matricula-fuera-del-compose` → `main` (tag v0.3.2) y `dev`
**Modelo:** opus (orquestador, sin subagentes) · **Esfuerzo:** medium

## Qué se hizo
- `docker-compose.yml`: `PLATE_LOOKUP_PROVIDER` y `PLATE_LOOKUP_API_KEY` pasan a `${VAR:-}` (se leen del `.env` de la raíz, no versionado). Sale del repo la clave real de RapidAPI.
- `docker-compose.prod.yml`: añadidas las dos variables, opcionales, en `x-backend-env`. Antes no llegaban al backend, así que la búsqueda de matrícula no funcionaba en producción.
- `.env.prod.example` y `docs/deployment-vps.md` §3: documentadas (opcionales; las claves externas solo en `.env.prod`).
- Docs: SEC-13 cerrado en `security.md` (pendiente la rotación); fila F-PLATE de `features.md` corregida (el interruptor del proveedor es `pnpm tenant:features` desde T-0001).

## Verificación
- `docker compose --env-file .env.prod.example -f docker-compose.prod.yml config` → OK, variables vacías sin error (`vehicles.service.ts:159-162` devuelve `null`).
- `docker compose config` (dev) → OK, toma la clave del `.env` local.
- `git grep 5f426b29` → solo el prefijo citado en el prompt; la clave ya no está en ficheros versionados.
- `node scripts/docs/generate.mjs --check` → al día.
- Sin tests nuevos: solo configuración, sin código.

## Decisiones
- D-015 (registrada al preparar): se rota la clave y no se reescribe el historial de git.

## Pendiente (usuario)
1. Rotar la clave en RapidAPI y desactivar la antigua.
2. Poner la nueva en `.env.prod` del VPS (`PLATE_LOOKUP_PROVIDER=rapidapi`) y en el `.env` local; desplegar v0.3.2.
