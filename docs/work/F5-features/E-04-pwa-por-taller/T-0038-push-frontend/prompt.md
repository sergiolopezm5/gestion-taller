---
id: T-0038
titulo: Activar y configurar los avisos push en la app
fase: F5-features
tipo: feature
feature: nueva (F-PWA)
prioridad: P2
estado: borrador
creado: 2026-12-05
epica: E-04
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0038-push-frontend
depende_de: [T-0036, T-0037]
---

# T-0038 · Push: frontend

> **Borrador.** Se afina con `/nuevo-prompt T-0038` cuando estén T-0036 (service worker) y T-0037 (API).

## Objetivo

El usuario activa los avisos con un toque (en iPhone, solo con la app instalada), elige cuáles recibe y, al tocar un aviso, la app se abre en la pantalla correspondiente. Al cerrar sesión se da de baja la suscripción de ese dispositivo. Si el servidor no tiene push configurado, no se ofrece.

## Entrega

- Pantalla o sección de avisos (estado del permiso, activar, «Enviar aviso de prueba», preferencias por aviso).
- Manejo de `push` y `notificationclick` en el service worker; baja al cerrar sesión.
- Tests (Vitest) de la lógica pura: estados del permiso, plataforma sin soporte, iPhone sin instalar.
- Changelog: «Avisos en el móvil: aprobaciones del asistente, trabajos asignados y alertas de tiempo en estado; cada uno se puede desactivar.»

## Depende de

T-0036 y T-0037.
