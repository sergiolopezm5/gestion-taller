---
id: T-0014
titulo: "Licencias: límites, caducidad, renovación, gracia, suspensión y revocación"
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: borrador
creado: 2026-11-27
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0014-licencias-limites-caducidad
depende_de: [T-0006]
---

# T-0014 · Licencias: límites, caducidad, renovación, gracia, suspensión y revocación

> **Borrador.** Es la parte **b** de la antigua T-0006 (D-045; ID asignado al afinar T-0006). Depende del modelo de planes y licencias de T-0006. Antes de lanzarla: `/nuevo-prompt T-0014`.

## Objetivo

Completar la licencia firmada con lo que la hace exigible: **límites** (`maxUsers` por taller o instancia y `maxTenants` por instancia dedicada, con sobrescritura por licencia), **fechas** (inicio, `expiresAt`, 15 días de gracia), **renovación**, **suspensión** y **revocación**, y el **estado de licencia** que la plataforma calcula y la instancia vuelve a calcular con el JWS (`vigente → en gracia → caducada`; `suspendida` y `revocada` = solo lectura, D-030). Los campos llegan al estado deseado como **adiciones** al objeto `license` de T-0006.

## Entrega verificable

Pantallas de licencia con fechas, límites, renovar, suspender y revocar; avisos en Inicio (caducan en ≤ 30 d, en gracia); `maxTenants` aplicado por la plataforma al dar de alta talleres; estado deseado con `state`, `expiresAt`, `graceDays` y `limits`; **mismas fixtures y mismo cálculo en los dos lados** (la función pura de estado se prueba con reloj simulado en cada transición: CU4, CU5); revisión de `security` (fechas, zonas horarias y reloj de referencia, D-041).

## Dependencias

T-0006 (modelo `Plan`/`License`, features efectivas y `license` en el estado deseado) · ADR 0004 §2 · spec CU4, CU5 · T-0008b consumirá estos campos

## Changelog previsto

Interno: la plataforma gestiona límites, caducidad y renovación de las licencias y las firma en el estado deseado
