---
id: E-04
titulo: App instalable (PWA) por taller
fase: F5-features
features: [F-PWA, F-CFG, F-VOICE]
estado: hecho
creado: 2026-12-05
---

# E-04 · App instalable (PWA) por taller

## Objetivo

Que la app de gestión se pueda **instalar en el móvil (y en escritorio) como una PWA con el nombre y el logo del taller**, totalmente funcional en modo app: micrófono (asistente), cámara habilitada y **notificaciones push**. El taller **sube su logo** una vez y se usa en la PWA (icono, pantalla de inicio) y dentro de la app de gestión. Un usuario pertenece a un solo taller, así que cada móvil tiene instalada la PWA de un único taller. Mismo código y mismo mecanismo en la SaaS y en las instalaciones dedicadas.

## Decisiones de partida

- La instalación se ofrece **solo dentro de la app, con la sesión iniciada**. El login es genérico: antes de entrar no se sabe de qué taller es el usuario (D-237).
- Un solo origen para todos los talleres SaaS (sin subdominios). Tras el login, la app enlaza un **manifiesto dinámico del taller** que sirve el backend en una ruta pública con una **clave aleatoria del taller** (el navegador pide el manifiesto y los iconos sin JWT). La dedicada usa lo mismo (D-237).
- El logo que sube el taller se usa en la PWA y en la app de gestión (D-238).
- Push en v1: **asistente por aprobar** (a ADMIN y SA; al autor, si se aprobó o rechazó), **OT, trabajo o cita asignados al mecánico** y **alerta de tiempo en estado** (T-0033). Cada usuario puede desactivar cada aviso. Las citas nuevas o movidas quedan fuera (D-239).
- Cámara: en esta épica **solo se habilita** (hoy `Permissions-Policy: camera=()` la bloquea). Las fotos de la OT y la lectura de matrícula irán en otra épica (D-240).
- Partición en 6 tareas con diseño primero (D-241).

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0034 · Diseño de la PWA por taller | `spec.md` de la épica + ADR 0008 + riesgos SEC nuevos en `security.md` + F-PWA en `features.md` | — | hecho |
| 2 | T-0035 · Logo del taller | Subir, cambiar y quitar el logo (Ajustes > Empresa), iconos derivados guardados, logo en la barra de la app | T-0034 | hecho |
| 3 | T-0036 · PWA instalable por taller | Manifiesto e iconos públicos por clave, service worker, «Instalar app» (Android y pasos en iPhone), modo app, proxy (`sw.js`, cámara) | T-0035 | hecho |
| 4 | T-0037 · Push: backend | VAPID por entorno (opcional), suscripciones, preferencias, envío y los tres avisos de v1 | T-0034 | hecho |
| 5 | T-0038 · Push: frontend | Activar avisos (con gesto; iPhone solo instalada), preferencias por aviso, push y clic en el SW → pantalla | T-0036, T-0037 | hecho |
| 6 | T-0039 · Seguridad, regresión y prueba en dispositivos | Revisión de `security`, prueba en Android e iPhone, docs de despliegue (VAPID, HTTPS, CA interna) | T-0035 a T-0038 | hecho |

- `borrador` = la tarea depende del diseño de otra anterior. Antes de lanzarla, se afina con `/nuevo-prompt T-NNNN`.
- Cada tarea tiene su carpeta aquí dentro (`T-NNNN-slug/`) y se lanza sola, en su propia conversación.
- T-0037 solo depende del diseño: puede ir en paralelo con T-0035 y T-0036 (en otro worktree).

## Preguntas abiertas de la épica · **resueltas en T-0034**

Todas resueltas en el [spec de la épica](spec.md) (§3, con la alternativa elegida y la descartada) y en el [ADR 0008](../../../decisions/0008-pwa-por-taller.md). De negocio, con el usuario: alerta a A/SA y recepción (D-242), PWA y push para todos (D-243), avisos sin matrícula (D-244), dónde sale el logo (D-245) y alerta solo en horario (D-267). Riesgos: SEC-36 a SEC-43 en `docs/architecture/security.md`.

- ✓ **Manifiesto**: `id`, `start_url` y `scope` por taller; qué pasa en Chrome Android si la PWA se abre con la sesión cerrada (que no se «actualice» al icono genérico: guardar la clave del taller en el dispositivo al iniciar sesión); sin manifiesto en el login genérico.
- ✓ **Clave pública del taller**: longitud, rotación, si va en `Tenant` o en `TenantSettings`, cómo la recibe el front (respuesta del login, `/auth/me` o ajustes).
- ✓ **Logo**: almacenamiento (propuesta: en la BD, re-codificado con `sharp`; sin volumen nuevo y entra en los backups), formatos (PNG, JPEG y WebP; **sin SVG**), tamaño máximo, iconos derivados (192, 512, maskable, 180 de Apple y favicon), color de fondo del icono maskable, `sharp` en la imagen Docker. ¿En qué más pantallas sale (TV, documentos impresos)?
- ✓ **Service worker**: plugin (`vite-plugin-pwa` en `injectManifest`) o escrito a mano; qué se cachea (esqueleto sí, `/api` nunca); pantalla sin conexión; aviso de versión nueva tras un despliegue; no interferir con `/tv/*` (que va también por HTTP, D-170).
- ✓ **Push**: tabla de suscripciones y de preferencias; **lista blanca de servicios push** para el `endpoint` que manda el cliente (SSRF); contenido mínimo del aviso (pasa por Google y Apple); limpieza en 404 y 410, al cerrar sesión y al dar de baja un usuario; envío tras el commit y sin bloquear la petición.
- ✓ **Alerta de tiempo en estado por push**: hoy se calcula al leer el panel (`dashboard/dashboard.widgets.ts`); hace falta un cron que detecte el cruce y avise una vez por cruce. ¿A quién (ADMIN y SA, recepción, el mecánico de la OT)?
- ✓ **Plan**: ¿la PWA y el push son para todos o el push es una feature de plan en la plataforma (`F-PLATFORM`)?
- ✓ **Dedicadas en LAN**: con la CA interna de Caddy, el service worker solo se registra si el dispositivo confía en la raíz; push exige salida a internet hacia los servicios push.
- ✓ **iPhone**: push solo con la app instalada (iOS 16.4+); almacenamiento separado de Safari (hay que volver a iniciar sesión dentro de la PWA); el icono no se actualiza tras instalar si el logo cambia.

## Cierre (2026-12-06, T-0039)

Épica cerrada. `security` APTO sobre el código final (SEC-36 a SEC-45, D-299 a D-308). La **prueba en dispositivos** (Android, iPhone, escritorio y dedicada en LAN) quedó preparada con su guion en el `log.md` de T-0039, pero **no se ejecutó antes de cerrar**: el usuario lo aceptó expresamente. Si alguna celda de la matriz falla al probarla, se abre un bug con `/nuevo-prompt`. Quedan fuera: Node 20 sin soporte (SEC-45, tarea aparte, D-307), `react-router` y Nest 11 (tarea de dependencias).
