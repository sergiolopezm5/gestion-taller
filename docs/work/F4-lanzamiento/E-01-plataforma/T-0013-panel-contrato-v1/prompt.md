---
id: T-0013
titulo: Panel del contrato v1: ficha de instancia, alertas, claves y talleres por asignar
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: borrador
creado: 2026-11-27
epica: E-01
lanzar:
  modelo: sonnet          # provisional: se confirma al afinar
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [frontend, qa]
rama: feat/T-0013-panel-contrato-v1
depende_de: [T-0012]
---

# T-0013 · Panel del contrato v1

> **Borrador.** Depende de T-0012 (backend ya cerrado con e2e). Antes de lanzarla: `/nuevo-prompt T-0013` para afinarla (modelo, criterios y verificación).

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo y escribe `/ejecutar T-0013`. Provisional: UI sin cambios de backend.

## Objetivo

Que el equipo vea y opere el contrato v1 desde `apps/platform-web`: estado de cada instancia, alertas abiertas, acciones de clave y talleres adoptados pendientes de asignar. Solo UI: los endpoints ya existen (T-0012).

## Contexto mínimo (leer solo esto)

- `docs/architecture/platform.md` §Clientes, instancias y talleres (T-0005) y §Host público `/v1` (T-0012): estados y endpoints del panel.
- `docs/_generated/platform-api-endpoints.md` — rutas `/instances/*` y `/instances/:id/tenants/*`.
- `docs/architecture/platform-contract.md` — qué significa cada alerta y cada campo de `lastReportedState`.
- `docs/decisions/LOG.md` D-048 (platform-web copia tokens y primitivas) y D-061 (alcance de esta tarea).

## Requisitos / criterios de aceptación

- [ ] Ficha de instancia: estado, último contacto, versión, `hasKey`, rotación pendiente, `lastReportedState`, `reportedFeatures`, `openAlerts`.
- [ ] Acciones de clave: solicitar rotación; revocar con reauth y mostrar el token de registro una sola vez.
- [ ] Alertas: listar abiertas y resolver (`SEQ_REGRESSION`, `MULTIPLE_ORIGINS`, `UNKNOWN_TENANT_REF`, `KEY_ROTATION_STALE`).
- [ ] Ficha de taller: estado, `ownerEmail`, `ownerActivated`, `adoptionId`, `reportedFeatures`.
- [ ] "Por asignar": talleres `ADOPTED` con el formulario de asignación (`name` + `clientId`).
- [ ] Inicio: `instancesWithoutContact` y `openAlerts` de `/overview`.
- [ ] Todo lo que llega de la instancia se pinta como texto (SEC-20); nada como HTML.
- [ ] Solo tokens y primitivas de platform-web; sin colores de paleta.
- [ ] Tests: vistas, flujo de reauth y textos hostiles; los 32 tests actuales siguen en verde.
- [ ] Docs: `architecture/platform.md` (vistas), `product/features.md` (F-PLATFORM).
- [ ] Changelog: "Interno: el panel muestra el estado de cada instancia, sus alertas y sus talleres por asignar."

## Fuera de alcance

- Cambios en `platform-api` salvo un bug encontrado (en ese caso, se reabre T-0012).
- Agente de la instancia (T-0008a) y `apps/frontend`.
- Despliegues y actualizaciones (T-0010).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna.

## Plan sugerido por agente

1. **frontend**: vistas, formularios y acciones de clave sobre los endpoints existentes.
2. **qa**: tests de vistas, reauth y textos hostiles.

## Verificación

```bash
cd apps/platform-web && pnpm lint && pnpm build && pnpm test
node scripts/docs/generate.mjs --check
```
