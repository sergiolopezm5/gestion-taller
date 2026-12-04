---
id: T-0009
titulo: Actualizador en el host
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
agentes: [backend, qa, security]
rama: feat/T-0009-actualizador-host
depende_de: [T-0007, T-0008]
---

# T-0009 · Actualizador en el host

> **Borrador.** Depende del diseño de T-0003 (spec.md de la épica y ADR 0004). Antes de lanzarla: `/nuevo-prompt T-0009` para afinarla (contexto, criterios, verificación).

## Objetivo

Un contenedor `updater` instalado junto a la instancia dedicada que recibe la orden de actualizar, hace copia de seguridad, descarga las imágenes de la versión objetivo, aplica `migrate deploy`, comprueba la salud y vuelve atrás si falla.

## Entrega verificable

Imagen y servicio `updater` en el compose de instancias, con permisos mínimos y verificación de firma; pruebas de actualización correcta, de fallo con vuelta atrás y de salto de varias versiones.

## Dependencias

T-0007, T-0008 · diseño de T-0003

## Changelog previsto

Interno: actualizador automático para instalaciones dedicadas
