---
id: E-01
titulo: Plataforma de gestión de clientes y actualizaciones
fase: F4-lanzamiento
features: [F-PLATFORM, F-SAAS]
estado: preparado
creado: 2026-11-25
---

# E-01 · Plataforma de gestión de clientes y actualizaciones

## Objetivo

Una aplicación aparte (ADR 0003), con usuarios y BD propios, desde la que el proveedor gestiona **todas las instancias** (el SaaS y cada instalación dedicada, en PC local o en el dominio del cliente, siempre con internet): alta, configuración, planes, licencias y límites, suspensión, borrado y **actualizaciones sin ejecutar código a mano**. Las versiones salen de las releases del repositorio (tag en `main`). El SaaS se actualiza entero; en las dedicadas se elige a cuáles.

## Decisiones de partida

- Las actualizaciones selectivas son **por instancia**: el SaaS actualiza todos sus talleres a la vez; las dedicadas se eligen una a una (D-016)
- Las dedicadas se actualizan con un **agente en el host** (contenedor `updater`: backup, imagen, `migrate deploy`, vuelta atrás). El proveedor lo lanza desde la plataforma (D-017)
- La licencia controla: plan con features, límites numéricos, caducidad y renovación, y bloqueo (solo lectura tras periodo de gracia) si la instancia no contacta con la plataforma (D-018)
- Primera versión: usuarios solo del proveedor y su equipo técnico, sin facturación, pagos ni portal de clientes (D-019)
- Mecanismo (propuesta de ADR 0003): la instancia siempre inicia la conexión (*pull*). Se confirma en T-0003

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0003 · Diseño de la plataforma | Spec de la épica + ADR 0004: contrato, licencias, actualizador, seguridad y firma | — | preparado |
| 2 | T-0004 · Esqueleto de la plataforma | `apps/platform-api` + `apps/platform-web`, BD propia, login del equipo con 2FA, auditoría | T-0003 | borrador |
| 3 | T-0005 · Gestión de instancias y talleres | Alta, edición, suspensión, reactivación y borrado de instancias y tenants | T-0004 | borrador |
| 4 | T-0006 · Planes, licencias y límites | Planes, features por cliente, límites, caducidad y renovación | T-0005 | borrador |
| 5 | T-0007 · Publicación de releases | Tag → imágenes versionadas en el registro + catálogo de versiones con notas | T-0004 | borrador |
| 6 | T-0008 · Agente de instancia | En la app del taller: registro, estado deseado, licencia aplicada, gracia sin conexión | T-0005, T-0006 | borrador |
| 7 | T-0009 · Actualizador en el host | Contenedor `updater`: backup → imagen → `migrate deploy` → vuelta atrás | T-0007, T-0008 | borrador |
| 8 | T-0010 · Despliegues y vista de actualizaciones | Selección de instancias dedicadas, lanzamiento y estado; vista de novedades del SUPERADMIN | T-0009 | borrador |

- `borrador` = depende del diseño de T-0003. Antes de lanzarla, se afina con `/nuevo-prompt T-NNNN`.
- Cada tarea se lanza sola, en su propia conversación.
- T-0006 puede dividirse en dos (planes/features y límites/caducidad) al afinarla.

## Preguntas abiertas de la épica (se resuelven en T-0003)

- Instalador de dedicadas: ¿Docker Desktop basta en un PC local o hace falta instalador nativo? (el script de instalación va en F4.3, fuera de esta épica)
- ¿Cuánto dura el periodo de gracia sin conexión y qué se limita después (solo lectura, o aviso)?
- ¿Versiones soportadas (N-2) y qué hacer con una instancia demasiado antigua?
- Registro de imágenes (GHCR u otro) y firma de releases (cosign o similar)
- Qué datos exactamente envía la instancia (versión, estado, nº de usuarios y de tenants para los límites), sin datos de negocio
- Borrado de un cliente: ¿borrado lógico con retención o físico?
