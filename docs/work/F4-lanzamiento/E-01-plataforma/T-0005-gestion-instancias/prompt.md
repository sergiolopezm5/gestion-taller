---
id: T-0005
titulo: Gestión de instancias, clientes y talleres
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
rama: feat/T-0005-gestion-instancias
depende_de: [T-0004]
---

# T-0005 · Gestión de instancias, clientes y talleres

> **Borrador.** Depende del diseño de T-0003 (spec.md de la épica y ADR 0004). Antes de lanzarla: `/nuevo-prompt T-0005` para afinarla (contexto, criterios, verificación).

## Objetivo

Desde la plataforma, dar de alta, editar, suspender, reactivar y eliminar clientes, instancias (el SaaS y las dedicadas) y los talleres (tenants) de cada una, sustituyendo `pnpm tenant:create` y `pnpm tenant:features`.

## Entrega verificable

CRUD de clientes, instancias y tenants con estados (activo, suspendido, borrado); registro de la instancia con su clave; auditoría. El borrado y la suspensión quedan en el estado deseado para que lo aplique la instancia (T-0008).

## Dependencias

T-0004 · diseño de T-0003

## Changelog previsto

Interno: gestión de clientes, instancias y talleres desde la plataforma
