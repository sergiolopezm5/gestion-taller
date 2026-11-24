---
id: E-NN
titulo: <objetivo de la épica>
fase: F?-xxx
features: [F-XXX]
estado: preparado        # preparado | en-curso | hecho | descartado
creado: AAAA-MM-DD
---

# E-NN · <título>

## Objetivo

<Qué se consigue al terminar la épica entera, 3–5 líneas.>

## Decisiones de partida

- <decisión tomada con el usuario> (D-NNN en `docs/decisions/LOG.md`)

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-NNNN · <título> | <entregable verificable> | — | preparado |
| 2 | T-NNNN · <título> | | T-NNNN | borrador |

- `borrador` = la tarea depende del diseño de otra anterior. Antes de lanzarla, se afina con `/nuevo-prompt T-NNNN`.
- Cada tarea tiene su carpeta aquí dentro (`T-NNNN-slug/`) y se lanza sola, en su propia conversación.

## Preguntas abiertas de la épica

- <lo que se resolverá en la tarea de diseño o con el usuario>
