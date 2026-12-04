---
id: T-0031
titulo: Frontend de la cita de día sin hora
fase: F5-features
tipo: feature
feature: F-APPT
prioridad: P2
estado: borrador
creado: 2026-12-04
epica: E-03
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0031-frontend-cita-sin-hora
depende_de: [T-0030]
---

# T-0031 · Frontend de la cita de día sin hora

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0031`.
Antes de ejecutarla: `/nuevo-prompt T-0031` para afinarla con el diseño de T-0030.

## Objetivo

En el formulario de cita, poder marcar «Sin hora» y elegir solo el día. En el calendario (`/schedule`, vista de escritorio y agenda móvil) esas citas salen en una **banda fuera del horario, encima de la hora de inicio del día**, y su duración cuenta en la carga del día. Se les puede dar hora (arrastrando a la rejilla o editando) y pasan a ser citas normales.

## Entrega

Casilla «Sin hora» en `appointments/components/appointment-form.tsx`; banda del día en `schedule/components/full-calendar-shell.tsx` y `mobile-agenda-view.tsx`; carga del día en `planning/components/day-load-bar.tsx`; hoja de la cita (`agenda-item-sheet.tsx`) con «Poner hora». Solo tokens y primitivas del design system.

## Depende de

T-0030 (modelo y API). Sin detalle técnico hasta afinarla.
