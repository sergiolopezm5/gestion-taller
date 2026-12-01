---
id: T-0020
titulo: Seguridad y regresión del asistente de voz
fase: F5-features
tipo: feature
feature: nueva (F-VOICE)
prioridad: P2
estado: borrador
creado: 2026-12-01
epica: E-02
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [security, qa, docs-keeper]
rama: feat/T-0020-seguridad-regresion-asistente-voz
depende_de: [T-0019]
---

# T-0020 · Seguridad y regresión del asistente de voz

> **Borrador**: se afina con `/nuevo-prompt T-0020` cuando termine T-0019 (diseño en `spec.md` de la épica).

## Objetivo

Revisión de seguridad, tests de aislamiento y juego de unas 30 frases reales como regresión; documentación y estado.

## Entrega

Informe de security, correcciones, docs de arquitectura y producto actualizados y features.md con F-VOICE.

## Notas

- Entrada: `docs/work/F5-features/E-02-asistente-voz/brief.md` y `spec.md`
- Changelog: Interno: revisión y regresión del asistente de voz
