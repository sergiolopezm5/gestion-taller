---
id: T-0039
titulo: Revisar la seguridad y probar la PWA en Android, iPhone y una dedicada en LAN
fase: F5-features
tipo: security
feature: nueva (F-PWA)
prioridad: P2
estado: borrador
creado: 2026-12-05
epica: E-04
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [security, qa, docs-keeper]
rama: chore/T-0039-seguridad-dispositivos-pwa
depende_de: [T-0035, T-0036, T-0037, T-0038]
---

# T-0039 · Seguridad, regresión y prueba en dispositivos

> **Borrador.** Se afina con `/nuevo-prompt T-0039` cuando T-0035 a T-0038 estén hechas.

## Objetivo

Cerrar la épica: `security` revisa los riesgos SEC-36+ de T-0034 sobre el código final, `qa` hace la regresión, y el usuario prueba con un guion en Android (Chrome), iPhone (Safari 16.4+), escritorio y una dedicada con la CA interna. Docs de despliegue al día.

## Entrega

- Informe de `security` (APTO o hallazgos corregidos) y SEC-36+ cerradas o aceptadas.
- Guion de prueba manual en el `log.md`: instalar, icono y nombre del taller, micrófono, cámara, avisos de los tres tipos, cerrar sesión, versión nueva, sin conexión.
- `deployment-vps.md`: VAPID, HTTPS obligatorio para instalar, CA interna y salida a internet para push en dedicadas.
- Changelog: «Interno: revisión de seguridad y prueba en dispositivos de la app instalable.»

## Depende de

T-0035, T-0036, T-0037 y T-0038.
