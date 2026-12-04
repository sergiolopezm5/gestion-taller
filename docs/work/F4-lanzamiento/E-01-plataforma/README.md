---
id: E-01
titulo: Plataforma de gestión de clientes y actualizaciones
fase: F4-lanzamiento
features: [F-PLATFORM, F-SAAS]
estado: en-curso
creado: 2026-11-25
---

# E-01 · Plataforma de gestión de clientes y actualizaciones

**Diseño:** [spec de la épica](spec.md) · [ADR 0004](../../../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) (contrato, licencias, actualizador, releases y seguridad).

## Objetivo

Una aplicación aparte (ADR 0003), con usuarios y BD propios, desde la que el proveedor gestiona **todas las instancias**: el SaaS y cada instalación dedicada, en un PC local o en el dominio del cliente, siempre con internet. Desde ahí se hace el alta, la configuración, los planes, las licencias y límites, la suspensión, el borrado y las **actualizaciones sin ejecutar código a mano**. Las versiones salen de las releases del repositorio (tag en `main`). El SaaS se actualiza entero; en las dedicadas se elige a cuáles.

## Decisiones de partida

- D-016 Actualizaciones selectivas **por instancia**: el SaaS entero; las dedicadas, una a una
- D-017 Las dedicadas se actualizan con un contenedor `updater` en el host, que lanza el proveedor desde la plataforma
- D-018 La licencia controla: plan con features, límites, caducidad y renovación, y solo lectura sin contacto
- D-019 Primera versión solo para el proveedor y su equipo: sin facturación, pagos ni portal de clientes
- D-020 Comunicación *pull*: la instancia inicia siempre la conexión (registro, heartbeat, estado deseado)
- D-021 Sin contacto: aviso desde el día 7 y solo lectura a los 30. Licencia caducada: 15 días de gracia y luego solo lectura. Nunca se borran datos
- D-022 Dedicadas: el SUPERADMIN aplica la versión objetivo dentro de un plazo; si vence, se aplica en la ventana nocturna; el proveedor puede forzarla
- D-023 Versiones soportadas N-2 minor; las más antiguas quedan "sin soporte" y saltan a la última
- D-024 GHCR privado con token de solo lectura rotable; imágenes firmadas con cosign
- D-025 La instancia envía solo datos mínimos y operativos, sin datos personales ni de negocio
- D-026 Borrado solo lógico desde la plataforma; el físico, manual a petición (RGPD)
- D-027 Docker Desktop (Windows/macOS) soportado para dedicadas en un PC local
- D-028 La plataforma va de momento en el VPS Arsys; se mueve a un VPS aparte antes de lanzar a clientes
- D-029 `apps/platform-api` y `apps/platform-web`, misma pila que la app del taller
- D-030…D-046: ver la lista al final del [spec](spec.md)

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0003 · Diseño de la plataforma | Spec de la épica + ADR 0004: contrato, licencias, actualizador, seguridad y firma | — | hecho |
| 2 | T-0004 · Esqueleto de la plataforma | `apps/platform-api` + `apps/platform-web`, BD propia, login del equipo con TOTP, auditoría | T-0003 | hecho |
| 3 | T-0005 · Clientes, instancias y talleres (sec) | Modelo, estados, secretos de alta y panel; sin hablar aún con instancias | T-0004 | hecho |
| 3b | T-0012 · Contrato v1 con las instancias (sec) | `/v1` registro, heartbeat y estado deseado firmado; rotación y revocación de clave; adopción; alertas; fixtures | T-0005 | hecho |
| 3c | T-0013 · Panel del contrato v1 | Ficha de instancia (estado, alertas, claves), ficha de taller, "Por asignar" e Inicio con instancias sin contacto | T-0012 | hecho |
| 4 | T-0006 · Planes y features de plan (sec) | Planes, licencia por taller/instancia con sobrescrituras y `license.features` firmada en el estado deseado | T-0012 | hecho |
| 4b | T-0014 · Licencias: límites, caducidad y renovación (sec) | Límites, fechas, gracia, suspensión, revocación y estado de licencia firmados | T-0006 | borrador |
| 5 | T-0007 · Cadena de releases e imágenes firmadas (sec) | Tag aprobado → 3 imágenes firmadas en GHCR + `release.json` firmado con notas; compose de instancia por imágenes; `deploy.sh --image-tag`; migración N-2 | T-0004 | hecho |
| 5a | T-0016 · Scripts de tenant en modo imagen | `tenant:create` y `tenant:features` sin `tsx` ni `prisma/scripts/` en `taller-backend`: compilados en `dist/` o con un comando `taller-admin` | T-0007 | borrador |
| 5b | T-0015 · Catálogo de versiones en la plataforma (sec) | Modelo `Release`, importación y sincronización con firma verificada, retirar, `/versiones` y "sin soporte" | T-0007, T-0013 | borrador |
| 6 | T-0008 → **a** Agente (sec) · **b** Licencia aplicada (sec) | Registro, estado deseado y tenants; solo lectura, límites, banners y vista Plan | T-0012, T-0006 (a), T-0014 (b) | borrador |
| 7 | T-0009 → **a** Updater en Linux (sec) · **b** Docker Desktop y VPS SaaS | Updater con proxy de socket: pull/verificar → backup → `migrate deploy` → vuelta atrás | T-0007, T-0008a | borrador |
| 8 | T-0010 · Despliegues y vista de actualizaciones | Ofrecer y forzar versiones, estado por pasos; vista de novedades del SUPERADMIN | T-0009a, T-0008b, T-0015 | borrador |

- `borrador` = antes de lanzarla se afina con `/nuevo-prompt T-NNNN`. Las divisiones a/b son una propuesta del spec: **los IDs definitivos se asignan al afinarlas**.
- (sec) = revisión de `security` obligatoria.
- Cada tarea se lanza sola, en su propia conversación. Detalle de entregas, riesgos y requisitos de seguridad: [spec, Partición](spec.md#partición).
- Fuera de la épica: mudar la plataforma a un VPS aparte antes de lanzar a clientes (D-028, SEC-16).

## Preguntas resueltas (T-0003)

- **Instalador / Docker Desktop:** Docker Desktop soportado, con sus limitaciones documentadas; el instalador va en F4.3 (D-027)
- **Gracia sin conexión:** aviso al día 7, solo lectura al 30; licencia caducada, 15 días de gracia (D-021). Suspensión = solo lectura (D-030); en solo lectura no se ficha (D-034)
- **Versiones soportadas:** N-2 minor; las más antiguas, "sin soporte" y salto a la última (D-023). Plazo de 7 días y ventana de 03:00 a 05:00, ajustables por instancia (D-033)
- **Registro y firma:** GHCR privado + cosign (D-024), cadena de releases con aprobación del usuario (D-037)
- **Datos que envía la instancia:** solo mínimos y operativos (D-025)
- **Borrado:** solo lógico; el físico, manual a petición (D-026); exportación por volcado SQL manual (D-035)
- **Features de plan y límites:** `plateLookup` y `aiEstimation` (D-031); superar un límite solo bloquea las altas (D-032)
