---
id: T-0037
titulo: Avisos push en el backend (suscripciones, preferencias y los tres avisos de v1)
fase: F5-features
tipo: feature
feature: nueva (F-PWA)
prioridad: P2
estado: borrador
creado: 2026-12-05
epica: E-04
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security]
rama: feat/T-0037-push-backend
depende_de: [T-0034]
---

# T-0037 · Push: backend

> **Borrador.** Se afina con `/nuevo-prompt T-0037` cuando T-0034 deje el spec. Puede ir en paralelo con T-0035 y T-0036.

## Objetivo

El backend guarda las suscripciones push de cada usuario y sus preferencias, y envía los tres avisos de v1 (D-239): asistente por aprobar (y resultado al autor), OT, trabajo o cita asignados al mecánico, y alerta de tiempo en estado. Las claves VAPID son por entorno; sin ellas, push desactivado (regla 10).

## Entrega

- Migración aditiva (suscripciones y preferencias), endpoints con `@Roles` y tenant del JWT, lista blanca de hosts del `endpoint`, envío tras el commit sin bloquear la petición, limpieza en 404 y 410 y al dar de baja un usuario.
- Disparadores en el asistente, las asignaciones de mecánico y un cron para el cruce del límite de tiempo en estado (una vez por cruce).
- Tests: aislamiento entre tenants, preferencias respetadas, sin VAPID no envía, `endpoint` fuera de la lista blanca rechazado, cron sin avisos repetidos.
- Docs: variables nuevas en `deployment-vps.md` y `.env` de ejemplo; `node scripts/docs/generate.mjs`.
- Changelog: «Interno: avisos push en el servidor (asistente por aprobar, asignaciones al mecánico y alerta de tiempo en estado).»

## Depende de

T-0034 (modelo, destinatarios y contenido de cada aviso).
