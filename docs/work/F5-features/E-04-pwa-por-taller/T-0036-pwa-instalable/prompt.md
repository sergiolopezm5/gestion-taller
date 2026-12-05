---
id: T-0036
titulo: Hacer la app instalable como PWA con el nombre y el logo del taller
fase: F5-features
tipo: feature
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
agentes: [backend, frontend, qa, security]
rama: feat/T-0036-pwa-instalable
depende_de: [T-0035]
---

# T-0036 · PWA instalable por taller

> **Borrador.** Se afina con `/nuevo-prompt T-0036` cuando T-0034 deje el spec y T-0035 los iconos.

## Objetivo

Con la sesión iniciada, la app ofrece «Instalar app»: en Android y escritorio con el aviso del navegador, en iPhone con los pasos de «Añadir a pantalla de inicio». La app instalada lleva el nombre y el icono del taller del usuario, funciona a pantalla completa con micrófono y cámara, y avisa cuando hay versión nueva. El login sigue siendo genérico y no ofrece instalar (D-237).

## Entrega

- Backend: clave pública aleatoria del taller; manifiesto e iconos públicos por clave (sin datos más allá de nombre e iconos), con caché y limitador.
- Frontend: `<link rel=manifest>` y `apple-touch-icon` del taller tras el login (y persistentes en el dispositivo), service worker, pantalla sin conexión, aviso de versión nueva, botón «Instalar app», ajustes de modo app (zonas seguras, navegación sin botón atrás del navegador).
- Proxy y `server.cjs`: `sw.js` sin caché, tipo MIME de `.webmanifest`, `Permissions-Policy` con `camera=(self)` (D-240), CSP con `manifest-src` y `worker-src`.
- Tests: manifiesto por clave (clave inexistente = 404, sin filtrar otros talleres), `server.cjs` (node:test), Lighthouse instalable.
- Changelog: «La app se puede instalar en el móvil con el nombre y el logo del taller (menú > Instalar app).»

## Depende de

T-0035 (iconos derivados) y el spec de T-0034.
