---
id: E-09
titulo: No perder los datos al crear o recibir una OT
fase: F4-lanzamiento
features: [F-WO, F-APPT, F-SIGN, F-PWA]
estado: preparado
creado: 2026-12-14
---

# E-09 · No perder los datos al crear o recibir una OT

## Objetivo

Reportado en v0.6.1 por un taller que usa la **PWA en iPhone**: tras rellenar casi toda una OT (no sabe si «Nueva OT» o «Recibir vehículo» de una cita), con los datos y la firma del cliente, todo se perdió sin descartar nada y la OT no se creó. No se sabe más del incidente.

El análisis del código (2026-12-14) encontró varias causas comprobadas. Al terminar la épica:
- ningún giro de pantalla, recarga, cierre de la app, caducidad de sesión, gesto atrás ni actualización hace perder lo escrito;
- si el formulario no se puede enviar, se dice por qué.

## Causas encontradas (por probabilidad)

1. **Girar el móvil o cruzar los 767 px vuelve a montar el modal.** `ResponsiveModal` cambia de Drawer a Dialog (`shared/ui/responsive-modal.tsx:98, 153`). «Nueva OT» se vacía entera. En «Recibir», el pad se borra al montarse (`signature-pad-field.tsx:69-72` llama a `onChange(null)`). En «Hoy», `today-view.tsx:157-164` puede incluso desmontar la vista. → T-0079
2. **Sesión caducada** (refresh 401) → `RedirectToLogin` desmonta la app (`app/route-guards.tsx:26-31`). El polling del fichaje activo (15 s) lo dispara aunque no se pulse nada. → T-0075 (causa) y T-0080 (borrador)
3. **iOS cierra la PWA en segundo plano** (cámara, WhatsApp…). No hay borrador en ningún formulario. → T-0080
4. **«Hay una versión nueva → Actualizar»** recarga sin preguntar (`shared/pwa/register-sw.ts:76-85`). El toast queda por encima de los modales (`z-[70]`). → T-0080
5. **«Crear OT» no hace nada y no dice por qué.** Pasa con una matrícula temporal de más de 20 caracteres o un teléfono de más de 50: el buscador no tiene `searchMaxLength` y el teléfono no tiene `maxLength`. El error cae en un campo sin mensaje y `focusFirstError` no encuentra nada. → T-0079
6. **El gesto atrás cierra «Nueva OT» sin preguntar.** `?create=work-order` se añade con push (`shared/hooks/use-create-intent.ts:36-46`). → T-0079
7. **«Recibir» se vacía si la cita se recarga** con datos distintos (`receive-vehicle-dialog.tsx:65-68`). El pad sigue diciendo «Firmado» y la OT se crea sin firma. → T-0079
8. **«¿Descartar cambios?» no salta en «Nueva OT»** si solo se ha firmado, marcado el combustible o elegido de una lista: no se pasa `isDirty` (`workflow-page.tsx:261-278`). → T-0079
9. Menores: un aviso push navega sin guardia (`shared/pwa/use-sw-navigate.ts:8`) → T-0080. Un error de render tira el formulario (sin ErrorBoundary local) → T-0079. Tras crear, el formulario se vacía antes de cerrarse (`create-work-order-form.tsx:146-156`) → T-0079.

Descartado: el envío es atómico (una petición con la firma) y los diálogos anidados no cierran el padre.

## Decisiones de partida

- Borrador en `localStorage` con caducidad de 24 h, por taller y usuario. Se borra al crear, al descartar y al cerrar sesión (D-429).
- La sesión sin «Recordarme» pasa a 7 días (D-427, T-0075).

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0079 · Formularios de OT estables y con errores visibles | Modal estable al girar, firma que sobrevive a volver a montarse, «Recibir» sin reinicios, `isDirty` completo, atrás con guardia, errores de validación visibles, ErrorBoundary local | — | preparado |
| 2 | T-0080 · Borrador autoguardado de la OT y protecciones de salida | Borrador de «Nueva OT» y «Recibir» (con la firma) que se restaura; «Actualizar» y avisos push con guardia | T-0079 | preparado |

- Cada tarea se lanza sola, en su propia conversación.
- T-0075 (sesión) va suelta pero ataca la causa 2; conviene lanzarla antes o en paralelo.

## Preguntas abiertas de la épica

- Más adelante (sin tarea aún): volver a entrar desde un modal sin salir de la pantalla cuando caduca la sesión. Con T-0075 y el borrador de T-0080 debería dejar de hacer falta; se decidirá tras usarlo.
- Telemetría de errores del frontend (no hay ninguna): sin ella, un incidente como este no se puede reconstruir. Proponer con `/nuevo-prompt` si se quiere.
