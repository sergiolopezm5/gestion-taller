---
id: T-0007
titulo: "Publicación de releases: imágenes y catálogo de versiones"
fase: F4-lanzamiento
tipo: chore
feature: F-PLATFORM
prioridad: P1
estado: borrador
creado: 2026-11-25
epica: E-01
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [backend, qa]
rama: feat/T-0007-publicacion-releases
depende_de: [T-0004]
---

# T-0007 · Publicación de releases: imágenes y catálogo de versiones

> **Borrador.** Depende del diseño de T-0003 (spec.md de la épica y ADR 0004). Antes de lanzarla: `/nuevo-prompt T-0007` para afinarla (contexto, criterios, verificación).

## Objetivo

Que un tag en `main` publique imágenes versionadas de la app del taller en un registro y que la plataforma conozca las versiones disponibles con sus notas, sacadas de `CHANGELOG.md`.

## Entrega verificable

Workflow o script de release que construye y firma las imágenes (back y front), las sube al registro y notifica a la plataforma; catálogo de versiones con novedades y compatibilidad de migraciones; `docker-compose` de instancias que usa imágenes en lugar de construir en el servidor.

## Dependencias

T-0004 · diseño de T-0003

## Changelog previsto

Interno: las releases publican imágenes versionadas y alimentan el catálogo de la plataforma
