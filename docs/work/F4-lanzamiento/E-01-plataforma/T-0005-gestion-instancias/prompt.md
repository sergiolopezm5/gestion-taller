---
id: T-0005
titulo: Clientes, instancias y talleres gestionados (modelo, estados y panel)
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: preparado
creado: 2026-11-25
afinado: 2026-11-26
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0005-gestion-instancias
depende_de: [T-0004]
---

# T-0005 · Clientes, instancias y talleres gestionados (modelo, estados y panel)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0005`.
¿Por qué esta configuración? Schema nuevo, permisos de BD y acciones sensibles del equipo; modo `plan` para aprobar el modelo antes de escribir. `security` revisa al final.

## Objetivo

En la plataforma (ya con login, TOTP y auditoría, T-0004), el equipo puede dar de alta y gestionar **clientes**, **instancias** (el SaaS y las dedicadas) y **talleres gestionados** (los tenants de una instancia) con sus estados, y generar los secretos de un solo uso (token de registro y código de activación). Todo queda auditado y persistido como estado deseado.

**Todavía no habla con ninguna instancia** y no firma nada: la API pública `/v1`, la firma Ed25519, el heartbeat y la adopción de tenants existentes son T-0012. Aquí solo hay datos, reglas, permisos y pantallas. Las instancias aplicarán estos estados cuando exista el agente (T-0008a).

Referencias: [spec](../spec.md) (modelo, estados, roles, CU1, CU2, CU7, CU12) y [ADR 0004](../../../../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) §1 y §5.

## Contexto mínimo (leer solo esto)

- `docs/work/F4-lanzamiento/E-01-plataforma/spec.md` — "Modelo de datos" (Client, Instance, ManagedTenant), "Estados", "Roles del equipo", "Pantallas", CU1, CU2, CU7, CU12
- `docs/architecture/platform.md` — estructura, roles y la sección del rol `platform_runtime`
- `apps/platform-api/prisma/schema.prisma` y la migración inicial (`apps/platform-api/prisma/migrations/*/migration.sql`, `GRANT` hacia la línea 105) — patrón de rol `platform_runtime` con `UPDATE` por columnas y sin `DELETE`; **cada tabla nueva necesita sus `GRANT`**
- `apps/platform-api/src/team/team.controller.ts` y `team.service.ts` — patrón de módulo: `@Roles`, `@RequireReauth()`, `@Auth()`, `requestMeta(req)`, auditoría en la misma transacción
- `apps/platform-api/src/audit/audit.service.ts:31` — `record()` y el filtrado de secretos
- `apps/platform-api/test/db/` (`team.e2e-spec.ts`, `access-control.e2e-spec.ts`, `db-permissions.e2e-spec.ts`, `run.sh`) — patrón de pruebas con Postgres real
- `apps/platform-web/src/features/team/` y `apps/platform-web/src/app/routes.tsx` — patrón de feature (api, hooks, pages) y rutas
- `apps/platform-web/src/shared/ui/one-time-secret-dialog.tsx` y `secret-block.tsx` — para mostrar una sola vez token y código

## Requisitos / criterios de aceptación

### Modelo y BD (`apps/platform-api`)

- [ ] Migración **aditiva** con `Client`, `Instance` y `ManagedTenant` según el spec. Para no tocar el esquema dos veces, `Instance` incluye ya los campos que usará T-0012 (hash de la clave actual y de la anterior con su caducidad, rotación pendiente, versión actual, último contacto, `desiredSeq`) y `ManagedTenant` el `platformRef`; **en esta tarea nadie los escribe salvo el alta**
- [ ] `platformRef` = uuid aleatorio generado por la plataforma (nunca derivado de un id local); único
- [ ] Estados con `enum`: Instancia `PENDING_REGISTRATION | ACTIVE | SUSPENDED | DELETED`; Taller gestionado `PENDING | ACTIVE | SUSPENDED | DELETED` (+ `ADOPTED`, reservado para T-0012); Cliente `ACTIVE | DELETED`. Transiciones válidas en un único módulo puro con tests: `ACTIVE ↔ SUSPENDED`, cualquiera → `DELETED` (irreversible), `DELETED` no admite más cambios
- [ ] Borrado **solo lógico** (`DELETED` + `deletedAt` + motivo); no hay `DELETE` de filas (D-026). Un cliente no se puede dar de baja mientras tenga instancias o talleres que no estén `DELETED`; baja de una instancia → sus talleres pasan a `DELETED` en la misma transacción
- [ ] Solo puede existir **una instancia `SAAS` no borrada** (índice único parcial); las `DEDICATED` exigen cliente, la `SAAS` no lo tiene
- [ ] Valores por defecto de instancia: zona horaria `Europe/Madrid`, plazo 7 días, ventana `03:00-05:00` (D-033), editables con validación (IANA válida, plazo 1–60, ventana `HH:MM-HH:MM`)
- [ ] La migración concede a `platform_runtime`, **tabla a tabla**: `SELECT`/`INSERT` y `UPDATE` solo de las columnas que la app necesita (sin `id`, `createdAt`, `platformRef` ni las columnas de clave que escribirá T-0012), **sin `DELETE` ni `TRUNCATE`**. FK `ON UPDATE/ON DELETE RESTRICT`

### Secretos de un solo uso

- [ ] **Token de registro** (dedicadas): ≥ 256 bits aleatorios, caduca a las 72 h, se muestra **una sola vez** al crearlo o regenerarlo y en BD solo queda su hash SHA-256 y la caducidad. Regenerar invalida el anterior. Lo pueden generar OWNER y SUPPORT (spec); solo en instancias `PENDING_REGISTRATION`
- [ ] **Código de activación** (talleres `PENDING`): ≥ 100 bits aleatorios, un solo uso, caduca a los 7 días, mismo tratamiento (una sola vez, solo hash). Regenerarlo: **solo OWNER**, con re-autenticación TOTP, **solo si el taller sigue `PENDING` y `ownerActivated=false`** (D-036); queda auditado
- [ ] Ninguna respuesta de la API (listados, fichas, auditoría) devuelve hashes ni los secretos tras el momento de crearlos; hay test que lo comprueba recorriendo todos los endpoints nuevos

### API (`apps/platform-api`), sin prefijo, con `X-Platform-Request` en los métodos de escritura

- [ ] Módulos `clients`, `instances` y `managed-tenants`, con DTOs de class-validator (`whitelist`, longitudes máximas, sin HTML: se trata todo como texto, SEC-20), `@Roles()` explícito en cada ruta y paginación + búsqueda por nombre y estado
- [ ] Recursos: `/clients`, `/instances`, `/instances/:id/tenants` y las acciones `POST …/suspend`, `…/reactivate`, `…/delete`, `…/registration-token`, `…/activation-code`
- [ ] Permisos (matriz del spec): OWNER y SUPPORT ven todo y pueden dar de alta y editar clientes, instancias y talleres y regenerar el token de registro; **solo OWNER** (con `@RequireReauth()`) suspende, reactiva, da de baja y regenera el código de activación
- [ ] **Suspender o dar de baja la instancia SaaS** (afecta a todos sus talleres) exige además confirmar escribiendo el nombre de la instancia (`confirmName`) y un motivo; el resto de suspensiones y bajas piden motivo
- [ ] El alta de un taller en el SaaS pide nombre, cliente y el email del SUPERADMIN inicial (validado y normalizado). Queda `PENDING` y devuelve el código de activación una sola vez (CU1). En dedicadas, los talleres los crea el instalador y no se dan de alta desde aquí
- [ ] Cada cambio genera `AuditEvent` en **la misma transacción** (alta, edición con antes/después, transiciones con motivo, generación de secretos sin el secreto) con entidad e id
- [ ] Todo id que llega por URL o cuerpo se verifica (que el taller es de esa instancia, que el cliente existe y no está borrado); respuestas de error sin filtrar existencia de recursos a quien no tiene permiso

### Panel (`apps/platform-web`)

- [ ] Rutas `/clientes`, `/clientes/:id`, `/instancias`, `/instancias/:id` y `/instancias/:id/talleres/:tid` con listados filtrables y fichas, en español y con el design system copiado (sin colores de paleta, hex, `text-[Npx]` ni elementos nativos con primitiva)
- [ ] Acciones sensibles con diálogo de confirmación y motivo; las reservadas al OWNER no se muestran a SUPPORT y piden la re-autenticación TOTP ya existente
- [ ] Token y código se muestran con `one-time-secret-dialog` y desaparecen al cerrar
- [ ] Inicio (`/`) muestra recuentos de clientes, instancias y talleres por estado (las alertas de contacto y licencia llegan con T-0012 y T-0006)
- [ ] Todo texto de una instancia (nombres, mensajes) se pinta como texto, nunca como HTML

### Tests y calidad

- [ ] `platform-api` unit: máquina de estados, generación y hash de secretos, caducidades
- [ ] `platform-api` e2e con Postgres real (`pnpm test:e2e:db`): matriz OWNER/SUPPORT, ids de otra instancia o cliente rechazados, regeneración que invalida lo anterior, código no regenerable tras activar, índice de una sola SaaS, baja en cascada, auditoría en cada acción, ninguna respuesta con hashes o secretos, `platform_runtime` sin `DELETE` sobre las tablas nuevas
- [ ] `platform-web`: listados y fichas con estados, acciones ocultas a SUPPORT, diálogo de secreto de un solo uso
- [ ] `pnpm lint` y `pnpm build` de las dos apps sin errores nuevos

### Docs y changelog

- [ ] `docs/architecture/platform.md`: modelo, estados y matriz de roles ampliada; `node scripts/docs/generate.mjs` y `--check` pasan (ya documentan `platform-*`)
- [ ] `docs/product/features.md` (F-PLATFORM) · `docs/architecture/deployment-models.md` (fila "Alta de talleres": ya se gestiona en la plataforma; las instancias la aplicarán con el agente, T-0008a)
- [ ] Changelog (Interno): "La plataforma ya gestiona clientes, instancias y talleres con sus estados y secretos de alta (T-0005)"

## Fuera de alcance

- La API pública `/v1`, la firma del estado deseado, el heartbeat, la rotación de clave y la **adopción** de tenants existentes: **T-0012**
- Planes, features y límites (T-0006a) y licencias (T-0006b): el taller no tiene todavía plan en este modelo
- El agente en la app del taller y los scripts `tenant:*` (siguen funcionando; se bloquean en T-0008a)
- Despliegues y versiones (T-0007, T-0010); mudanza de la plataforma a otro VPS
- Cualquier cambio en `apps/backend` o `apps/frontend`

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **Cliente con NIF/CIF:** por defecto opcional y **no** único (puede haber duplicados por errores o filiales). Alternativa: único cuando exista
2. **Baja de cliente:** por defecto se bloquea si queda algo sin dar de baja (ver criterios). Alternativa: baja en cascada con doble confirmación
3. **Quién crea la instancia SaaS:** por defecto el OWNER desde el panel (una sola, índice único). Alternativa: solo por CLI en la mudanza/puesta en marcha

## Plan sugerido por agente

1. **backend**: migración con `GRANT`s, módulos `clients`, `instances`, `managed-tenants`, máquina de estados pura, generación de secretos, auditoría transaccional, DTOs
2. **frontend**: rutas, listados, fichas, diálogos de acción y de secreto, recuentos de Inicio, cliente HTTP y claves de consulta propios
3. **qa**: unit, e2e con Postgres real y tests del web (lista de criterios)
4. **security** (solo lectura, obligatorio): permisos de BD, matriz de roles, secretos de un solo uso, IDs cruzados, respuestas sin hashes y entrada no confiable; los P1/P2 se corrigen antes de cerrar

## Verificación

```bash
cd apps/platform-api && pnpm install && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd apps/platform-api && pnpm test:e2e:db      # Postgres real (test/db/run.sh)
cd apps/platform-web && pnpm install && pnpm lint && pnpm build && pnpm test
node scripts/docs/generate.mjs && node scripts/docs/generate.mjs --check
git status --short    # sin cambios en apps/backend ni apps/frontend
# a mano con el stack local (docs/architecture/platform.md): alta de cliente → instancia dedicada → token de registro mostrado una vez →
# alta de taller en el SaaS → código de activación una vez → suspender, reactivar y dar de baja con SUPPORT (oculto) y OWNER (con TOTP) → auditoría
```
