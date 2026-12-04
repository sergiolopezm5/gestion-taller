# Documentación · mapa

Punto de entrada para personas y agentes. **Lee solo lo que tu tarea necesita**: la tabla te dice qué.

## Qué leer según la tarea

| Tarea | Lee (en este orden) | No hace falta |
|---|---|---|
| Cualquiera | `STATUS.md` (estado vivo, ≤60 líneas) | — |
| Primera vez en el repo | `architecture/overview.md` (1 página) | — |
| Endpoint nuevo / cambio backend | `architecture/backend.md` → `_generated/api-endpoints.md` (solo tu módulo) → `_generated/data-model.md` (solo tus modelos) | frontend, design-system |
| Pantalla nueva / cambio UI | `architecture/design-system.md` → `architecture/frontend.md` → `_generated/frontend-map.md` | backend.md |
| Cambio de schema Prisma | `architecture/backend.md` §Prisma → `_generated/data-model.md` | — |
| Seguridad / auditoría | `architecture/security.md` → `_generated/api-endpoints.md` §Resumen de flags | design-system |
| Tests / release | `architecture/testing.md` (publicar una versión: `architecture/release-chain.md`) | product/* |
| Evaluar feature nueva | `product/scope.md` → `product/features.md` → `product/roadmap.md` | architecture/* salvo impacto |
| Desplegar | `deployment-vps.md` | todo lo demás |
| Ramas, merges, releases | `git-workflow.md` | — |
| Instalaciones de clientes, config, flags | `architecture/deployment-models.md` | — |
| Entender el negocio | `product/scope.md` §Flujo → `product/glossary.md` | — |
| ¿Por qué se hizo así? ¿Ya se decidió? | `decisions/LOG.md` (grep) → el ADR enlazado | — |
| Notas de versión, novedades | `/CHANGELOG.md` | — |
| Plataforma, gestión de clientes, actualizaciones | `architecture/platform.md` → `_generated/platform-api-endpoints.md` / `platform-data-model.md` → `decisions/0004-plataforma-contrato-licencias-actualizaciones.md` (diseño) | apps del taller |

## Estructura

```
docs/
  README.md            este mapa
  STATUS.md            estado vivo: versión, en curso, siguiente, bloqueos
  product/             QUÉ: scope, catálogo de features, roadmap, glosario
  architecture/        CÓMO: stack, backend, frontend, design-system, security, testing, release-chain (publicación de versiones)
  decisions/           POR QUÉ: LOG.md (registro de todas las decisiones, D-NNN) + ADRs (NNNN-titulo.md), inmutables una vez aceptados
  _generated/          DERIVADO del código por scripts/docs/generate.mjs — nunca a mano
  work/                TRABAJO: INDEX.md + <fase>/<T-NNNN-slug>/ (prompt, log) o <fase>/<E-NN-slug>/ (épica con sus tareas)
  templates/           plantillas de prompt, épica, spec, log, ADR
  deployment-vps.md    operación en producción (VPS SaaS)
  git-workflow.md      ramas, merges, releases
/CHANGELOG.md          QUÉ HAY DE NUEVO: cambios por versión, con fecha, tarea y feature (fuente de las novedades)
```

Fuente de verdad, por orden: **código > `_generated/` > `architecture/` > `product/` > `work/`**. Si un doc contradice al código, gana el código y el doc se corrige en la misma tarea.

## Reglas de escritura (ahorro de tokens)

1. **Una cosa, un sitio.** Enlaza en vez de copiar. Nada de repetir el stack o las reglas de tenant fuera de `CLAUDE.md`/`architecture/`.
2. **Lo derivable se genera.** Endpoints, modelos y rutas salen de `node scripts/docs/generate.mjs`. No documentes a mano lo que el script ya extrae.
3. **Estilo telegráfico.** Viñetas, tablas, `ruta:línea`. Sin introducciones ni conclusiones. Un doc de arquitectura no pasa de ~200 líneas: si crece, divídelo.
4. **Documenta reglas y porqués, no código.** "Toda query filtra por tenantId porque…" sí; pegar el servicio, no.
5. **Estado en un solo lugar.** El progreso de una tarea vive en su `work/.../log.md`; el global en `STATUS.md`. No escribas estado en docs de arquitectura.
6. **Fechas absolutas** (2026-11-23), nunca "ayer" o "la semana pasada".
7. **IDs estables**: features `F-XXX` (`product/features.md`), tareas `T-NNNN` y épicas `E-NN` (`work/INDEX.md`), decisiones `D-NNN` (`decisions/LOG.md`), ADR `NNNN`.
8. **Toda decisión deja traza** en `decisions/LOG.md` (qué, cuándo, por qué, origen) y todo cambio entregado, en `CHANGELOG.md`.

## Mantener al día

- Tras tocar controllers, schema o router: `node scripts/docs/generate.mjs` (el cierre de la tarea lo hace). `--check` falla si están desactualizados.
- Al cerrar una tarea: `log.md` de la tarea, `decisions/LOG.md`, `CHANGELOG.md`, la línea en `work/INDEX.md`, `STATUS.md` y, si cambió una feature, su fila en `product/features.md`.
