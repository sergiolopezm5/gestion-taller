---
id: T-0016
titulo: "Altas de taller y scripts de tenant en modo imagen"
fase: F4-lanzamiento
tipo: chore
feature: F-PLATFORM
prioridad: P1
estado: borrador
creado: 2026-12-01
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa]
rama: chore/T-0016-tenant-scripts-imagen
depende_de: [T-0007]
---

# T-0016 · Altas de taller y scripts de tenant en modo imagen

> **Borrador.** Antes de lanzarla: `/nuevo-prompt T-0016`.

## Problema

`pnpm tenant:create` y `pnpm tenant:features` usan `tsx` y `prisma/scripts/`, que la imagen `taller-backend` no lleva. En una instalación por imágenes no hay forma de dar de alta talleres.

## Opciones

- Compilar los scripts en `dist/` dentro de la imagen.
- Una imagen o comando `taller-admin` aparte.

## Bloquea

Pasar el VPS a imágenes (`deployment-vps.md` §12).

## Changelog previsto

Interno: los scripts de alta de talleres funcionan con las imágenes de release.
