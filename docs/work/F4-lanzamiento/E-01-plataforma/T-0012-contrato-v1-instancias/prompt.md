---
id: T-0012
titulo: Contrato v1 con las instancias (registro, heartbeat y estado deseado firmado)
fase: F4-lanzamiento
tipo: feature
feature: F-PLATFORM
prioridad: P1
estado: borrador
creado: 2026-11-26
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security]
rama: feat/T-0012-contrato-v1-instancias
depende_de: [T-0005]
---

# T-0012 · Contrato v1 con las instancias (registro, heartbeat y estado deseado firmado)

> **Borrador.** Sale de dividir la T-0005 original (D-052). Antes de lanzarla: `/nuevo-prompt T-0012` para afinarla con lo que deje hecho T-0005.

## Objetivo

Que las instancias puedan hablar con la plataforma: `POST /v1/register` (token de registro de un solo uso → `instanceId` y clave de instancia), `POST /v1/heartbeat` (estado de la instancia → **estado deseado firmado** con EdDSA, `kid`, `nonce`, `seq`/`iat`) y `POST /v1/rotate-key`. Incluye el host público de `/v1`, **separado del panel** y sin lista blanca de IP, la clave de firma de la plataforma con su llavero (clave siguiente fuera de línea), la **adopción** de los tenants ya existentes (`platformRef`), las alertas por doble origen o `seq` que retrocede, y el contrato documentado con fixtures JSON compartidas.

## Entrega verificable

`/v1/*` con esquema estricto de entrada (SEC-20) y `error` como enum; JWS firmado y verificable con las fixtures; rotación de clave solo si está pendiente (la antigua vale 24 h); `docs/architecture/platform-contract.md` + `contracts/platform/v1/*.json`; tests de anti-replay, de clave revocada y de entrada maliciosa; revisión de `security` obligatoria. Activa el estado `ADOPTED` y la pantalla para asignar los talleres adoptados a un cliente.

## Dependencias

T-0005 (modelo `Instance`/`ManagedTenant` y secretos) · ADR 0004 §1 y §5 · spec (partición T-0005)

## Changelog previsto

Interno: la plataforma ya acepta el registro y el latido de las instalaciones, con estado deseado firmado
