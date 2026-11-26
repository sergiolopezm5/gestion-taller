# Estado del proyecto

> Estado vivo, máximo 60 líneas: lo antiguo pasa a `work/INDEX.md` o se borra. Lo actualiza el cierre de cada tarea. Las decisiones están en `decisions/LOG.md` y los cambios en `/CHANGELOG.md`.

**Actualizado:** 2026-11-26 · **Último tag:** v0.3.2 (2026-11-25, hotfix SEC-13; v0.3.1 y v0.3.2 pendientes de desplegar) · **Producción:** v0.2.0 publicado el 2026-11-17 (falta confirmar si ya está v0.3.0) · **Fase actual:** F1-seguridad

## En curso

- Épica E-01 (F-PLATFORM) en curso: T-0003 hecha (spec + ADR 0004). Siguiente tarea: T-0004, en `borrador`

## Siguiente (por orden)

1. Afinar T-0004 con `/nuevo-prompt T-0004` y lanzarla en una conversación nueva (`docs/work/F4-lanzamiento/E-01-plataforma/`). T-0005 a T-0010 siguen en borrador hasta su turno
2. Tarea F4 fuera de E-01 por crear: mudar la plataforma a un VPS aparte y rotar su clave antes de lanzar a clientes (SEC-16, D-028)
3. SEC-02 rate limiting · SEC-03 ValidationPipe global · infraestructura de tests de integración
4. Lint: pasar prettier al backend de una vez (`pnpm lint` lleva --fix y reformatea ~130 ficheros) y arreglar los errores de lint preexistentes del frontend (16, react-hooks/set-state-in-effect)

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

- 2026-11-26 · T-0003 (docs, E-01) · diseño de la plataforma: spec de la épica y ADR 0004 (contrato, licencias, updater, releases, seguridad); D-020…D-046
- 2026-11-25 · v0.3.2 (hotfix) · clave de matrículas fuera del compose; búsqueda de matrícula configurable en producción (T-0002). Pendiente: rotar la clave en RapidAPI
- 2026-11-25 · v0.3.1 (hotfix) · registro público desactivado, /admin eliminado, scripts de alta (T-0001)
- 2026-11-24 · F0 · sistema multiagente: docs, agentes, skills, generadores, registro de decisiones y changelog (ADR 0001–0003)
- 2026-11-17 · v0.3.0 (tag) · borrado forzado de OT/documentos, limpieza de datos
- 2026-11-17 · v0.2.0 · planificación, agenda, modo TV, rediseño del workflow
