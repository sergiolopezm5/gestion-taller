---
id: T-0004
titulo: Esqueleto de la plataforma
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
rama: feat/T-0004-esqueleto-plataforma
depende_de: [T-0003]
---

# T-0004 · Esqueleto de la plataforma

> **Borrador.** Depende del diseño de T-0003 (spec.md de la épica y ADR 0004). Antes de lanzarla: `/nuevo-prompt T-0004` para afinarla (contexto, criterios, verificación).

## Objetivo

Crear las dos aplicaciones nuevas, `apps/platform-api` y `apps/platform-web`, con su BD propia (Prisma), el login del equipo del proveedor (con 2FA) y la auditoría de acciones. Se despliegan en su propio dominio y nunca se instalan en casa de un cliente.

## Entrega verificable

Se puede entrar en la plataforma con un usuario del equipo, con 2FA y roles simples (propietario, soporte). Hay migraciones, tests de auth, auditoría de login y cambios, y docker-compose de la plataforma. Pantalla de inicio vacía con la navegación.

## Dependencias

T-0003 · diseño de T-0003

## Changelog previsto

Interno: esqueleto de la plataforma de gestión (apps/platform-*)
