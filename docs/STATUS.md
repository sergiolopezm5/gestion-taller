# Estado del proyecto

> Estado vivo, máximo 60 líneas: lo antiguo pasa a `work/INDEX.md` o se borra. Lo actualiza el cierre de cada tarea. Las decisiones están en `decisions/LOG.md` y los cambios en `/CHANGELOG.md`.

**Actualizado:** 2026-11-26 · **Último tag:** v0.3.2 (2026-11-25, hotfix SEC-13; v0.3.1 y v0.3.2 pendientes de desplegar) · **Producción:** v0.2.0 publicado el 2026-11-17 (falta confirmar si ya está v0.3.0) · **Fase actual:** F1-seguridad

## En curso

- Épica E-01 (F-PLATFORM) en curso: T-0003, T-0004 y T-0005 hechas (spec, ADR 0004, esqueleto, clientes/instancias/talleres). Siguiente: T-0012 (contrato `/v1`, borrador: afinar con `/nuevo-prompt T-0012` antes de `/ejecutar`). En paralelo: T-0006 y T-0007 (borrador)

## Siguiente (por orden)

1. Urgente, P2 en producción: hotfix SEC-22 (`server.cjs` del taller se cae con URI malformada): T-0011 preparada (`/ejecutar T-0011`, rama desde `main`)
2. T-0012 (contrato `/v1`, borrador: `/nuevo-prompt T-0012`, luego `/ejecutar`). T-0006 (planes) y T-0007 (releases) en borrador, pueden ir en paralelo. T-0008 a T-0010 siguen en borrador hasta su turno
3. Tarea F4 fuera de E-01 por crear: mudar la plataforma a un VPS aparte y rotar su clave antes de lanzar a clientes (SEC-16, D-028)
4. SEC-02 rate limiting · SEC-03 ValidationPipe global · infraestructura de tests de integración
5. Lint: pasar prettier al backend de una vez (`pnpm lint` lleva --fix y reformatea ~130 ficheros) y arreglar los errores de lint preexistentes del frontend (16, react-hooks/set-state-in-effect)

## Bloqueos y decisiones pendientes del usuario

- Confirmar D-035 (exportación de talleres dados de baja por volcado SQL; la puso el orquestador, sin confirmar) (`decisions/LOG.md`)
- Rotar la clave de RapidAPI y ponerla en `.env.prod` del VPS antes de desplegar v0.3.2 (`work/F1-seguridad/T-0002-clave-matricula-fuera-del-compose/log.md`)
- Producción: confirmar con SQL que no hubo registros ajenos antes de v0.3.1 (`work/F1-seguridad/T-0001-registro-superadmin/log.md`)

## Salud (baseline 2026-11-23)

| Área | Estado |
|---|---|
| Seguridad | 1 P0 (SEC-02), 5 P1 abiertos; SEC-15…21 de diseño sin implementar (`architecture/security.md`) |
| Tests back | 52 specs; 5 suites preexistentes rotas (customers, vehicles, capacity); tests de aislamiento en users/maintenance (Prisma mock) |
| Tests front | ninguno |
| CI | no hay |
| Deuda UI | 404 colores de paleta, 31 tablas nativas (`architecture/design-system.md`) |
| Flags API | 25 (`_generated/api-endpoints.md`) |

## Últimas entregas

- 2026-11-26 · T-0005 (feat, E-01) · clientes, instancias y talleres gestionados: modelo con una sola SaaS, estados, secretos de alta (una vez, solo hash) y panel con reauth TOTP. Seguridad: APTO, P3 corregidos. D-053…D-057. Sin hablar aún con instancias (T-0012)
- 2026-11-26 · T-0004 (feat, E-01) · esqueleto de la plataforma: `platform-api` y `platform-web` con login del equipo, TOTP obligatorio y auditoría; stack Docker probado. Seguridad: APTO CON CAMBIOS, corregido. D-047…D-051
- 2026-11-26 · T-0003 (docs, E-01) · diseño de la plataforma: spec de la épica y ADR 0004 (contrato, licencias, updater, releases, seguridad); D-020…D-046
- 2026-11-25 · v0.3.2 (hotfix) · clave de matrículas fuera del compose; búsqueda de matrícula configurable en producción (T-0002). Pendiente: rotar la clave en RapidAPI
- 2026-11-25 · v0.3.1 (hotfix) · registro público desactivado, /admin eliminado, scripts de alta (T-0001)
- 2026-11-24 · F0 · sistema multiagente: docs, agentes, skills, generadores, registro de decisiones y changelog (ADR 0001–0003)
- 2026-11-17 · v0.3.0 (tag) · borrado forzado de OT/documentos, limpieza de datos
- 2026-11-17 · v0.2.0 · planificación, agenda, modo TV, rediseño del workflow
