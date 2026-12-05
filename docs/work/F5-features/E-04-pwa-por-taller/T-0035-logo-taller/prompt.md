---
id: T-0035
titulo: Subir el logo del taller y usarlo en la app
fase: F5-features
tipo: feature
feature: nueva (F-PWA), F-SETTINGS
prioridad: P2
estado: borrador
creado: 2026-12-05
epica: E-04
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0035-logo-taller
depende_de: [T-0034]
---

# T-0035 · Logo del taller

> **Borrador.** Se afina con `/nuevo-prompt T-0035` cuando T-0034 deje el spec y el ADR 0008.

## Objetivo

ADMIN y SA suben, cambian y quitan el logo del taller en Ajustes > Empresa. El servidor lo valida, lo re-codifica y guarda los iconos derivados que usará la PWA. El logo sale en la app de gestión donde fije el spec (al menos la barra lateral). Sin logo, icono por defecto (D-238).

## Entrega

- Backend: migración aditiva, subida con validación de firma y tamaño (sin SVG), re-codificación e iconos derivados, endpoints con `@Roles`, tenant del JWT.
- Frontend: subir, previsualizar y quitar en Ajustes > Empresa; logo en la barra.
- Tests: validación (formato, tamaño, ficheros que se hacen pasar por imagen), aislamiento entre tenants, roles.
- Changelog: «Ajustes > Empresa: el taller puede subir su logo, que aparece en la app.»

## Depende de

T-0034 (almacenamiento, formatos, tamaños, pantallas donde sale).
