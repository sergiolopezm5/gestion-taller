# Estado del proyecto

> Estado vivo, máximo 60 líneas: lo antiguo pasa a `work/INDEX.md` o se borra. Lo actualiza el cierre de cada tarea. Las decisiones están en `decisions/LOG.md` y los cambios en `/CHANGELOG.md`.

**Actualizado:** 2026-11-24 · **Último tag:** v0.3.0 (2026-11-17) · **Producción:** v0.2.0 publicado el 2026-11-17 (falta confirmar si ya está v0.3.0) · **Fase actual:** F1-seguridad

## En curso

- (ninguna)

## Siguiente (por orden)

1. T-0001 · SEC-01: el registro público crea SUPERADMIN con acceso a otros tenants (**P0, afecta a producción**) → `work/F1-seguridad/T-0001-registro-superadmin/prompt.md`
2. Épica F-PLATFORM: plataforma separada y actualizaciones de los clientes. Se prepara con `/nuevo-prompt`, que la parte en varias tareas (ADR 0003, roadmap F4.1)
3. SEC-02 rate limiting · SEC-03 ValidationPipe global · infraestructura de tests de integración

## Bloqueos y decisiones pendientes del usuario

- Instancias dedicadas: ¿instalador nativo o Docker? ¿Licencia? ¿Se pueden forzar las actualizaciones? ¿Periodo de gracia sin conexión? (`architecture/deployment-models.md`)

## Salud (baseline 2026-11-23)

| Área | Estado |
|---|---|
| Seguridad | 2 P0, 5 P1 abiertos (`architecture/security.md`) |
| Tests back | 48 specs unitarios; e2e roto; 0 tests de aislamiento |
| Tests front | ninguno |
| CI | no hay |
| Deuda UI | 404 colores de paleta, 31 tablas nativas (`architecture/design-system.md`) |
| Flags API | 26 (`_generated/api-endpoints.md`) |

## Últimas entregas

- 2026-11-24 · F0 · sistema multiagente: docs, agentes, skills, generadores, registro de decisiones y changelog (ADR 0001–0003)
- 2026-11-17 · v0.3.0 (tag) · borrado forzado de OT/documentos, limpieza de datos
- 2026-11-17 · v0.2.0 · planificación, agenda, modo TV, rediseño del workflow
