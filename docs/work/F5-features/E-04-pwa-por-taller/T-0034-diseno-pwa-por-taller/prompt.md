---
id: T-0034
titulo: Diseñar la PWA por taller (logo, instalación, service worker y push)
fase: F5-features
tipo: docs
feature: nueva (F-PWA)
prioridad: P2
estado: preparado
creado: 2026-12-05
epica: E-04
lanzar:
  modelo: opus
  esfuerzo: medium
  modo: plan
  comando: claude --model opus --effort medium --permission-mode plan
agentes: [feature-analyst, security]
rama: docs/T-0034-diseno-pwa-por-taller
depende_de: []
---

# T-0034 · Diseñar la PWA por taller

## Cómo lanzarlo

`claude --model opus --effort medium --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0034`.
¿Por qué esta configuración? Es diseño sin código, con arquitectura y seguridad (endpoint público, subida de ficheros y push): opus razona las alternativas; `security` revisa el modelo de amenazas.

## Objetivo

Escribir el diseño que permita afinar y lanzar T-0035 a T-0039: el `spec.md` de la épica E-04 con criterios de aceptación por tarea, el ADR 0008 con las decisiones de arquitectura, los riesgos nuevos en `security.md` y la fila F-PWA en `features.md`. Sin código.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-04-pwa-por-taller/README.md`: decisiones de partida (D-237 a D-241) y **preguntas abiertas que hay que resolver**
- `docs/architecture/deployment-models.md` §Principios y `docs/deployment-vps.md` §10 (TLS, `internal` en §10.6, TV por HTTP D-170)
- `docs/architecture/security.md`: tabla de riesgos (último SEC-35)
- `apps/frontend/index.html:5`: sin manifiesto ni iconos (aún `vite.svg` y título «frontend»)
- `apps/frontend/server.cjs:10`: tipos MIME sin `.webmanifest`; `sendFile` (:30) sin cabeceras de caché (afecta a `sw.js`)
- `docker/proxy/caddy/common.caddy:11`: `Permissions-Policy` con `camera=()`; CSP Report-Only en :13 (`worker-src`, `manifest-src`)
- `apps/frontend/src/shared/lib/storage.ts:4`: el JWT va en `localStorage`
- `apps/backend/prisma/schema.prisma:17` (`Tenant`, solo `name`) y `:561` (`TenantSettings`)
- `apps/frontend/src/features/settings/pages/settings-empresa-page.tsx`: Ajustes > Empresa (donde iría el logo)
- Fuentes de los avisos push: `apps/backend/src/assistant/assistant-drafts.service.ts:596` (paso a `PENDING_APPROVAL`), `:771` (`approve`), `:820` (`reject`); asignaciones de mecánico en `work-orders/workflow/work-order-workflow.service.ts`, `shop-day/shop-day.service.ts`, `work-order-parts/work-order-parts.service.ts` y la acción `ASSIGN_APPOINTMENT_MECHANIC` del asistente; alerta de tiempo en estado: `WorkOrderColumn.alertAfterMinutes` (`schema.prisma:370`) calculada al leer en `dashboard/dashboard.widgets.ts`; cron de ejemplo en `assistant/assistant-cleanup.service.ts:15`
- Subida existente (patrón de validación de firma): `assistant/assistant.controller.ts` y `assistant/lib/audio.ts`

## Requisitos / criterios de aceptación

- [ ] `docs/work/F5-features/E-04-pwa-por-taller/spec.md` resuelve **cada** pregunta abierta del README de la épica, con la alternativa elegida y la descartada en una línea.
- [ ] El spec fija el flujo de instalación **solo tras el login** (D-237): Chrome y Edge (Android y escritorio) con `beforeinstallprompt`; iPhone con pasos de «Compartir > Añadir a pantalla de inicio»; dónde está el botón «Instalar app» y cuándo se oculta (ya instalada, `display-mode: standalone`).
- [ ] El spec define el manifiesto por taller: ruta pública (`/api/public/...`), clave aleatoria (longitud, generación, rotación, dónde se guarda y cómo llega al front), `id`/`start_url`/`scope`, nombre y nombre corto, colores, iconos y caché; y el comportamiento con la sesión cerrada en una PWA instalada.
- [ ] El spec define el logo: almacenamiento, formatos aceptados (sin SVG), tamaño máximo, re-codificación, iconos derivados, roles que suben y quitan (propuesta: ADMIN y SA), icono por defecto sin logo, y **todas** las pantallas de la app donde sale.
- [ ] El spec define el service worker: herramienta, estrategia de caché por tipo de ruta, pantalla sin conexión, aviso de versión nueva, exclusiones (`/api`, `/tv/*`), y cabeceras en `server.cjs` y Caddy (`sw.js` sin caché, `manifest-src`/`worker-src`, `camera=(self)`).
- [ ] El spec define el push: variables de entorno (VAPID y `subject`, sin dominios en el código), comportamiento sin ellas (push desactivado y oculto), modelo de datos (suscripciones y preferencias por usuario y aviso), endpoints con sus `@Roles`, **lista blanca de hosts del `endpoint`**, contenido de cada aviso (mínimo, sin datos personales salvo lo acordado), destinatarios de cada uno de los tres avisos de D-239, el cron de la alerta de tiempo en estado (frecuencia y «una vez por cruce») y la limpieza de suscripciones.
- [ ] Preguntas de negocio que el usuario decide en esta tarea (con `AskUserQuestion`, opciones y recomendación): destinatarios de la alerta de tiempo en estado; si el push es feature de plan; si la matrícula puede ir en el texto del aviso.
- [ ] `docs/decisions/0008-pwa-por-taller.md` (ADR) con contexto, decisión, alternativas (subdominio por taller, manifiesto `blob:`, cookie con `crossorigin=use-credentials`, logo en volumen o S3) y consecuencias; enlazado desde el spec.
- [ ] `docs/architecture/security.md`: riesgos nuevos (SEC-36 en adelante) con su mitigación prevista, revisados por `security`: subida del logo, endpoint público por clave (enumeración, filtrado de datos), SSRF por el `endpoint` del push, datos que pasan por los servicios push, suscripciones de usuarios dados de baja o de otro taller.
- [ ] `docs/product/features.md`: fila F-PWA (diseñada en T-0034).
- [ ] Criterios de aceptación y verificación concretos para T-0035 a T-0039 en el spec (para afinarlas después con `/nuevo-prompt T-NNNN`), incluida la matriz de dispositivos (Android Chrome, iPhone Safari 16.4+, escritorio Chrome) y la prueba de una dedicada en LAN.
- [ ] Docs: README de la épica con las preguntas abiertas marcadas como resueltas y el enlace al ADR.
- [ ] Changelog: «Interno: diseño de la app instalable (PWA) por taller, con logo y avisos push (spec de E-04 y ADR 0008).»

## Fuera de alcance

- Código de cualquier tipo, migraciones y dependencias nuevas.
- Fotos en la OT y lectura de matrícula con la cámara (D-240; otra épica).
- Avisos de citas nuevas o movidas (D-239).
- Subdominios por taller (D-237).
- Funcionamiento sin conexión más allá de una pantalla de aviso (salvo que el usuario lo pida en esta tarea).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Destinatarios de la alerta de tiempo en estado por push (ADMIN y SA, recepción, el mecánico de la OT).
- ¿Push como feature de plan (`F-PLATFORM`) o para todos?
- ¿La matrícula puede ir en el texto del aviso o solo «Tienes una OT nueva» y se ve al abrir?

## Plan sugerido por agente

1. **feature-analyst**: spec con todas las preguntas abiertas resueltas (las de negocio, preguntadas al usuario por el orquestador), ADR 0008, fila F-PWA y criterios de T-0035 a T-0039.
2. **security**: revisa el spec y el ADR; propone las filas SEC-36+ y su mitigación; marca lo que tiene que comprobar T-0039.
3. **feature-analyst**: incorpora la revisión y deja el spec cerrado.

## Verificación

```bash
test -f docs/work/F5-features/E-04-pwa-por-taller/spec.md
test -f docs/decisions/0008-pwa-por-taller.md
grep -n "F-PWA" docs/product/features.md
grep -n "SEC-36" docs/architecture/security.md
node scripts/docs/generate.mjs --check
git diff --stat dev -- apps/   # debe estar vacío: sin código
```
