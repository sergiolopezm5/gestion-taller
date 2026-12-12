---
id: E-07
titulo: Errores vistos en producción (formularios, citas, sesión, asistente e ICS)
fase: F4-lanzamiento
features: [F-APPT, F-AUTH, F-VOICE, F-CAL, F-CFG]
estado: preparado
creado: 2026-12-12
---

# E-07 · Errores vistos en producción

## Objetivo

Corregir lo que el usuario encontró usando la app en el taller real: formularios que dejan escribir de más y avisan tarde, en inglés y al final; citas sin hora que exigen un interruptor; el error «slots.0.label … 120»; la sesión que caduca en silencio y deja la app sin poder hacer nada; el asistente que junta dos trabajos en uno y crea un cliente «asignado»; y la importación de ICS sin selección explícita ni detección de duplicados robusta. Al terminar, todos los formularios siguen un único patrón (react-hook-form + zod) con el error en su campo, y la sesión dura mucho más en la PWA.

## Diagnóstico (causas confirmadas en el código, 2026-12-12)

| # | Problema | Causa |
|---|---|---|
| 1 | Se puede escribir más de 200 caracteres en el nombre del servicio | `apps/frontend/src/features/workOrderServices/components/planned-services-editor.tsx:174-183`: el `<Input>` no lleva `maxLength`. El backend corta en `create-appointment.dto.ts:32-34` (`@MaxLength(200)`) |
| 2 | El error sale abajo y escueto | 51 formularios con `useState` a mano. El error del servidor va al final del cuerpo (`shared/ui/responsive-modal.tsx:113,143`). `getErrorMessage` solo enseña `message[0]`, en crudo y en inglés (`shared/api/http-client.ts:79-97`). No hay FormField, ni validación al salir del campo, ni foco en el primer error |
| 3 | Sin hora exige el interruptor | `features/planning/lib/visits.ts:126`: fecha sin hora y sin `dayOnly` = visita con hora incompleta. Respaldo en el backend: `appointments.service.ts:181-184` |
| 4 | «slots.0.label … 120» | La primera visita sin nombre se envía con el título calculado (`appointment-form.tsx:346-348`, `visits.ts:110`), que puede pasar de 120. `WorkSlotInputDto.label @MaxLength(120)` (`work-slots/dto/work-slots.dto.ts:22-26`). En la BD, `label` no tiene límite |
| 5 | La sesión caduca y la app sigue | Un único JWT de 1 d (`auth/auth.module.ts:17-18`) en localStorage, sin refresh. `httpRequest` no trata el 401 y no hay `onError` global: se ve «Unauthorized» |
| 6a | Persona = «asignado» | `estimations/lib/job-text.ts:168`: `cliente` es un disparador fuerte que acepta minúsculas; `asignado` no está en `NOT_NAME` (174-190); no se detecta la negación |
| 6b | Dos trabajos se juntan en uno | `assistant/lib/assistant-prompt.ts:21`: no hay regla ni ejemplo para separar trabajos (el pipeline sí admite de 1 a 10) |
| 7 | ICS | Ya se deduplica por `importKey = uid@inicioISO`. Huecos: las casillas solo cambian el tipo en bloque; un evento movido se reimporta; no se cruza con las citas manuales; no se deduplica dentro del fichero |

## Decisiones de partida

- Base de formularios: react-hook-form + zod (D-357), con error por campo, validación al salir del campo, foco y scroll al primer error, y contador (D-358).
- Sesión caducada → login automático con vuelta a la página (D-361).
- Sesión larga: renovación automática con refresh rotativo en cookie httpOnly más «Recordarme» (D-359); duraciones en D-360.
- Citas: sin interruptor «Sin hora»; hora vacía = sin hora (D-362). `WorkSlot.label` a 200 (D-363).
- Asistente: separar trabajos distintos y no inventar clientes (D-364).
- ICS: la casilla decide y la detección de duplicados se refuerza; es preventivo, no se han visto duplicados reales (D-365).

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0056 · Sesión caducada → login automático | 401 → limpiar sesión, ir a `/login` con aviso y volver a la página | — | preparado |
| 2 | T-0057 · Citas: hora vacía = sin hora, límites y «slots.0.label» | Sin interruptor, contador 0/200, título y etiqueta dentro del límite | — | preparado |
| 3 | T-0062 · Asistente: varios trabajos y «sin cliente» | «No tengo cliente asignado» sin Persona; «aceite y pastillas» = 2 trabajos | — | preparado |
| 4 | T-0063 · ICS: selección explícita y duplicados robustos | Casilla = importar; detecta importados, movidos, manuales y repetidos | — | preparado |
| 5 | T-0058 · Base de formularios RHF + zod (pilotos: citas, cliente, login) | ADR, `components/ui/form.tsx`, errores del servidor por campo y en español | T-0057 | preparado |
| 6 | T-0059 · Formularios lote 1: taller diario | Migrados al patrón | T-0058 | borrador |
| 7 | T-0060 · Formularios lote 2: compras, inventario y plantillas | Migrados al patrón | T-0058 | borrador |
| 8 | T-0061 · Formularios lote 3: ajustes y resto | Migrados; ningún `<form>` fuera del patrón | T-0058 | borrador |
| 9 | T-0064 · Sesión larga con renovación automática y «Recordarme» | Refresh rotativo, duración según casilla y PWA, logout en servidor | T-0046, T-0056 | preparado |

- `borrador` = depende del diseño de T-0058. Antes de lanzarla, se afina con `/nuevo-prompt T-NNNN`.
- T-0064 va detrás de T-0046 (E-05, revocación por `tokenVersion`), que deja fuera expresamente el refresh y la duración.

## Preguntas abiertas de la épica

- Las duraciones exactas de la sesión (D-360) se confirman en T-0064.
- T-0058 decide si el pipe con mensajes estructurados se aplica por controller o ya como pipe global (coordinar con T-0047).
