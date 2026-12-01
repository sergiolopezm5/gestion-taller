---
id: T-0018
titulo: Backend del asistente de voz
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
agentes: [backend, qa]
rama: feat/T-0018-backend-asistente-voz
depende_de: [T-0017]
---

# T-0018 · Backend del asistente de voz

> **Borrador**: se afina con `/nuevo-prompt T-0018` cuando termine T-0017 (diseño en `spec.md` de la épica).

## Objetivo

Módulo `assistant` en el backend: spike de audio (Chrome, Safari, Android, Groq) y voz a texto con proveedores configurables, interpretación de acciones, borrador persistido, aprobación y aplicación.

## Entrega

Endpoints de interpretar, borrador (corregir, aprobar, descartar) y aplicar reutilizando los servicios actuales; analizador sin IA para fichajes; migración aditiva; tests de aislamiento entre tenants.

## Notas

- Entrada: `docs/work/F5-features/E-02-asistente-voz/brief.md` y `spec.md`
- Changelog: Interno: backend del asistente de voz
