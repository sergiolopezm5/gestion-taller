---
id: T-0010
titulo: Despliegues desde la plataforma y vista de actualizaciones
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
agentes: [backend, frontend, qa]
rama: feat/T-0010-despliegues-y-vista-actualizaciones
depende_de: [T-0009, T-0015]
---

# T-0010 · Despliegues desde la plataforma y vista de actualizaciones

> **Borrador.** Depende del diseño de T-0003 (spec.md de la épica y ADR 0004). Antes de lanzarla: `/nuevo-prompt T-0010` para afinarla (contexto, criterios, verificación).

## Objetivo

Desde la plataforma, elegir una o varias instalaciones dedicadas y lanzarles una versión (el SaaS se actualiza entero); ver el estado de cada despliegue. En la app del taller, el SUPERADMIN ve las novedades de la versión ofrecida y su historial.

## Entrega verificable

Pantalla de despliegues con selección de instancias, estados y errores; vista de actualizaciones en la app del taller con las notas del CHANGELOG; tests de extremo a extremo con una instancia de prueba.

## Dependencias

T-0009 · diseño de T-0003 · T-0015 (catálogo de versiones)

## Changelog previsto

Novedad: ves qué versión tienes, qué trae la siguiente y cuándo se actualizó tu taller
