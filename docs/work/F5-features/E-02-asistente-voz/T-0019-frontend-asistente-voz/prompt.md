---
id: T-0019
titulo: Frontend del asistente de voz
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
agentes: [frontend]
rama: feat/T-0019-frontend-asistente-voz
depende_de: [T-0018]
---

# T-0019 · Frontend del asistente de voz

> **Borrador**: se afina con `/nuevo-prompt T-0019` cuando termine T-0018 (diseño en `spec.md` de la épica).

## Objetivo

Botón de micrófono global y en la ficha de OT, grabadora con respaldo de texto, vista del borrador con dudas resueltas por selectores, bandeja de borradores por aprobar y ajustes de voz a texto.

## Entrega

Pantallas con el sistema de diseño, 'Volver a hablar', confirmación con un toque para fichajes y avisos de privacidad.

## Notas

- Entrada: `docs/work/F5-features/E-02-asistente-voz/brief.md` y `spec.md`
- Changelog: Nuevo: asistente de voz para fichar y apuntar mano de obra y material
