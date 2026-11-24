---
id: T-NNNN
titulo: <imperativo corto>
fase: F?-xxx
tipo: feature | bug | refactor | security | ui | test | docs | chore
feature: F-XXX            # ID de product/features.md, o "nueva"
prioridad: P0 | P1 | P2 | P3
estado: preparado         # o "borrador" si depende del diseño de otra tarea de la épica
creado: AAAA-MM-DD
epica: —                  # E-NN si forma parte de una épica
lanzar:
  modelo: opus | sonnet | haiku
  esfuerzo: low | medium | high | xhigh
  modo: plan | acceptEdits | auto | default
  comando: claude --model <m> --effort <e> --permission-mode <modo>
agentes: [backend, frontend, qa, security, feature-analyst, docs-keeper]   # solo los necesarios, en orden
rama: feat|fix|hotfix|docs|chore/T-NNNN-slug   # hotfix sale de main; el resto, de dev
depende_de: []
---

# T-NNNN · <título>

## Cómo lanzarlo

`<comando>` desde la raíz del repo y escribe `/ejecutar T-NNNN`.
¿Por qué esta configuración? <1 línea>

## Objetivo

<Qué cambia para el usuario o para el sistema. 2–4 líneas.>

## Contexto mínimo (leer solo esto)

- `docs/...` §<sección>
- `apps/.../fichero.ts:NN` — <por qué>

## Requisitos / criterios de aceptación

- [ ] <verificable>
- [ ] Tests: <qué casos>
- [ ] Docs: <qué actualizar>
- [ ] Changelog: <texto para el usuario del taller, o "Interno: …">

## Fuera de alcance

- <lo que NO se toca>

## Decisiones abiertas (preguntar al usuario antes de implementar)

- <si no hay, "ninguna">

## Plan sugerido por agente

1. **<agente>**: <entrega concreta>
2. ...

## Verificación

```bash
<comandos exactos>
```
