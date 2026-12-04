---
id: T-0015
titulo: "Catálogo de versiones en la plataforma"
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: borrador
creado: 2026-11-28
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0015-catalogo-versiones
depende_de: [T-0007, T-0013]
---

# T-0015 · Catálogo de versiones en la plataforma

> **Borrador.** Es la parte **b** de la antigua T-0007 (D-078). Depende del formato real de `release.json` y de la firma que fije T-0007. Antes de lanzarla: `/nuevo-prompt T-0015`.

## Objetivo

Que la plataforma conozca las versiones disponibles: modelo `Release` con digests, notas, `contractVersion` y `minFromVersion`; **importación manual** y **sincronización** (cada hora o a mano) de las GitHub Releases, con **verificación de la firma del manifiesto** antes de guardar; **retirar** una versión mala; pantalla `/versiones` con las notas; y el estado derivado **"sin soporte"** de una instancia cuya versión es anterior a N-2 minor (D-023, CU11), visible en la ficha, el listado y Inicio.

## Entrega verificable

Una release publicada por T-0007 aparece en `/versiones` tras importarla o sincronizarla, con su firma verificada; una con firma o esquema inválidos se rechaza sin guardarse; el OWNER puede retirarla con motivo y reauth; las instancias con versión < N-2 se marcan "sin soporte"; tests con Postgres real y con un `release.json` de ejemplo firmado con la clave de pruebas; revisión de `security` (entrada no confiable de la red, verificación de firma, salida de la plataforma a Internet).

## Dependencias

T-0007 (formato y firma de `release.json`, esquema en `contracts/platform/release/`) · T-0013 (patrón de panel y de estado de la instancia) · ADR 0004 §4

## Puntos a decidir al afinar

- Sincronización automática: la plataforma hoy no tiene salida a Internet (red `internal`); requiere una red con salida solo para `platform-api` y un token de solo lectura de las releases, o se queda en importación manual
- Dónde vive la clave pública de cosign en la plataforma y cómo se rota

## Changelog previsto

Interno: la plataforma mantiene el catálogo de versiones publicadas y marca las instancias sin soporte
