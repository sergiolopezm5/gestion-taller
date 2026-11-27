---
id: T-0008
titulo: Agente de instancia en la app del taller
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
agentes: [backend, qa, security]
rama: feat/T-0008-agente-instancia
depende_de: [T-0012, T-0006, T-0014]
---

# T-0008 · Agente de instancia en la app del taller

> **Borrador.** Depende del diseño de T-0003 (spec.md de la épica y ADR 0004). Antes de lanzarla: `/nuevo-prompt T-0008` para afinarla (contexto, criterios, verificación).

## Objetivo

Añadir a la app del taller un agente que se registra en la plataforma, envía su estado, recibe el estado deseado (tenants, features, límites, suspensión, versión objetivo) y lo aplica. Si la plataforma no responde, sigue con el último estado conocido y respeta el periodo de gracia.

## Entrega verificable

Módulo del backend con el contrato versionado, clave de instancia, aplicación de licencia, límites y features, modo solo lectura tras la gracia, y tests (incluida la caída de la plataforma). Activo por `DEPLOYMENT_MODE` y configuración, sin URLs en el código.

## Dependencias

T-0012, T-0006 (features), T-0014 (límites y caducidad, para T-0008b) · diseño de T-0003

## Changelog previsto

Mejora: tu taller se mantiene al día con su licencia y sus funciones desde la plataforma (según plan)
