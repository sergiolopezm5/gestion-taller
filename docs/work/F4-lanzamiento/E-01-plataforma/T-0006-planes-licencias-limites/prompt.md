---
id: T-0006
titulo: Planes, licencias y límites
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: borrador
creado: 2026-11-25
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0006-planes-licencias-limites
depende_de: [T-0005]
---

# T-0006 · Planes, licencias y límites

> **Borrador.** Depende del diseño de T-0003 (spec.md de la épica y ADR 0004). Antes de lanzarla: `/nuevo-prompt T-0006` para afinarla (contexto, criterios, verificación).

## Objetivo

Definir planes con las features que activan, sobrescribirlas por cliente, fijar límites (usuarios, talleres por instancia), caducidad y renovación, y el periodo de gracia sin contacto.

## Entrega verificable

Pantallas de planes y de licencia por instancia/tenant; cálculo del estado de licencia (vigente, en gracia, caducada, suspendida) y del estado deseado de features y límites; tests. Posible división en dos tareas.

## Dependencias

T-0005 · diseño de T-0003

## Changelog previsto

Interno: planes, licencias y límites en la plataforma
