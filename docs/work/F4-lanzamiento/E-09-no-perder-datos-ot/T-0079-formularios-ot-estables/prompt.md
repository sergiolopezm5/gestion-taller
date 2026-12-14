---
id: T-0079
titulo: Formularios de OT estables al girar, sin reinicios y con errores visibles
fase: F4-lanzamiento
tipo: bug
feature: F-WO
prioridad: P1
estado: preparado
creado: 2026-12-14
epica: E-09
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [frontend, qa]
rama: fix/T-0079-formularios-ot-estables
depende_de: []
---

# T-0079 · Formularios de OT estables al girar, sin reinicios y con errores visibles

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo (rama desde `dev`) y escribe `/ejecutar T-0079`.
¿Por qué esta configuración? Varias causas en piezas comunes (`ResponsiveModal`, pad de firma, `EntityPicker`) que usan muchos formularios: hace falta razonar el impacto y aprobar el plan.

## Objetivo

Primera tarea de la épica E-09 (leer su `README.md`). Se cierran las causas 1, 5, 6, 7, 8 y las menores de la épica. Resultado para el usuario:
- girar el móvil, o cambiar el tamaño de la ventana, con «Nueva OT» o «Recibir vehículo» abiertos no borra nada, tampoco la firma;
- «Recibir» no se reinicia solo;
- si algo impide crear la OT, se ve qué es;
- el gesto atrás y la X piden confirmación si hay cambios.

## Causas (confirmadas, rutas desde `apps/frontend/src`)

1. **Cambio de raíz del modal:** `shared/ui/responsive-modal.tsx:98-151` pinta un Drawer en móvil y `:153-180` un Dialog. `useIsMobile` (`shared/hooks/use-is-mobile.ts:4`, `max-width: 767px`) cambia al girar: React desmonta los hijos y el `useForm` de `CreateWorkOrderForm` (`features/workOrders/components/create-work-order-form.tsx`) vuelve a los valores por defecto.
2. **Pad de firma:** `features/workOrders/components/signature-pad-field.tsx:69-72` hace `clear()` y `onChange(null)` al montarse. No acepta un valor inicial, así que cualquier montaje nuevo borra la firma.
3. **«Hoy» se desmonta:** `features/workflow/components/today/today-view.tsx:157-164` marca `unavailable` en móvil y `workflow-page.tsx:85-97` cambia de vista, lo que desmonta `ReceiveVehicleFlow`.
4. **Reinicio de «Recibir»:** `features/appointments/components/receive-vehicle-dialog.tsx:65-68` hace `form.reset` cada vez que cambia el **objeto** `appointment`, no solo el id. Una recarga de `queryKeys.appointment` con datos distintos (por `invalidatePlanning()` o `refetchOnReconnect`) lo vacía. La `signatureResetKey` (`:63`) no cambia, así que el canvas sigue firmado y el formulario queda sin firma.
5. **Errores invisibles:** `features/workOrders/model/create-work-order-schema.ts:13-15` limita `vehiclePlateText` a 20, `customerContactPhone` a 50 y `customerContactName` a 200. Estos campos se rellenan con `setValue` desde los pickers (`create-work-order-form.tsx:207-256`), sin `FormMessage` ni `aria-invalid`. `features/vehicles/components/vehicle-picker.tsx` no pasa `searchMaxLength` y el teléfono temporal (`work-order-entity-pickers.tsx:89-91`) no tiene `maxLength`. `shared/forms/submit.ts:15-17` y `shared/forms/focus-first-error.ts:15-19` no encuentran a qué ir.
6. **Gesto atrás:** `shared/hooks/use-create-intent.ts:36-46` añade `?create=work-order` con push, y `workflow-page.tsx:102` deriva `open` de la URL. Atrás cierra el modal sin pasar por `useDirtyGuard`.
7. **`isDirty` incompleto:** `workflow-page.tsx:261-278` no pasa `isDirty` al `FormModal`. `shared/ui/use-dirty-guard.ts:31,57` solo detecta eventos `input` y `change`: firma, combustible (`fuel-level-selector.tsx:29-35`, botones) y elegir de una lista no cuentan. `create-work-order-form.tsx:100-103` (`setSignatureImage`) no usa `shouldDirty`.
8. **Menores:**
   - `create-work-order-form.tsx:146-156` hace `form.reset()` antes de que `workflow-page.tsx:284-289` espere las invalidaciones: se ve el formulario vacío con «Guardando…».
   - No hay ErrorBoundary dentro del modal: un error de render sustituye la página por `RouteErrorPage` (`app/router.tsx:101-106`).

## Contexto mínimo (leer solo esto)

- `docs/work/F4-lanzamiento/E-09-no-perder-datos-ot/README.md`.
- `docs/architecture/design-system.md` (ResponsiveModal, FormModal, D-412 sobre el foco).
- `features/appointments/components/receive-vehicle-flow.tsx` (estado fuera del modal: el modelo a seguir).
- `features/settings/hooks/use-unsaved-changes-guard.ts:11, 29-34` (`useBlocker` y `beforeunload` ya usados en Ajustes).

## Requisitos / criterios de aceptación

- [ ] **Modal estable:** `ResponsiveModal` fija Drawer o Dialog **al abrirse** y no lo cambia mientras siga abierto. Los demás usos no cambian de comportamiento con el modal cerrado.
- [ ] **Estado por encima del modal** en «Nueva OT», como ya hace «Recibir»: el `useForm` y el estado de las altas rápidas viven fuera de los hijos que pueden volver a montarse. Es una segunda línea de defensa y lo que necesita el borrador de T-0080. Si el plan propone otra forma igual de robusta, justificarla.
- [ ] **Firma:** `SignaturePadField` acepta `value` (dataURL) y lo pinta al montarse. Solo se borra cuando cambia `resetKey` explícitamente, nunca al montarse. Con `value` presente, no llama a `onChange(null)` al montarse.
- [ ] **«Hoy»:** abrir «Recibir» desde «Hoy» y girar el móvil no desmonta el diálogo. Se elige en el plan entre no recalcular `unavailable` con un diálogo abierto o sacar `ReceiveVehicleFlow` de `TodayView`.
- [ ] **«Recibir» sin reinicios:** el `reset` solo ocurre al abrir o cuando cambia `appointment.id` (ref con el id ya iniciado), nunca porque cambien los datos. El pad y el valor `signature` no se desincronizan nunca.
- [ ] **Errores visibles:**
  - el buscador del vehículo (`searchMaxLength` = límite de la matrícula temporal) y el teléfono temporal (`maxLength`) tienen tope;
  - los pickers muestran el error de `vehiclePlateText`, `customerContactName` y `customerContactPhone`, con `aria-invalid` para que `focusFirstError` llegue;
  - si al enviar hay errores de cliente sin elemento enfocable, el banner del modal dice qué falla (respaldo genérico en `formSubmitHandler`, válido para todos los formularios).
- [ ] **Atrás:** «Nueva OT» abierta con cambios pide confirmación antes de cerrarse por el gesto atrás o por un cambio de URL (`useBlocker` con `isDirty`, o abrir con `replace` y mantener `open` local). No debe bloquear la redirección al login por sesión caducada.
- [ ] **`isDirty` completo:** «Nueva OT» pasa `isDirty={form.formState.isDirty}`. Firma, combustible y elegir cliente o vehículo marcan el formulario como modificado (`shouldDirty: true`). La X y Cancelar piden confirmación en esos casos.
- [ ] **Tras crear:** el modal se cierra y después se reinicia el formulario. No se ve el formulario vacío mientras se guarda.
- [ ] **ErrorBoundary local** en el contenido de `FormModal`. Un error de render enseña un aviso dentro del modal («Algo ha fallado en este formulario») sin desmontar la página.
- [ ] Tests (regla 8; mock de `matchMedia` para alternar móvil y escritorio):
  1. «Nueva OT» rellena → cambiar `isMobile` con el modal abierto → los valores y la firma siguen;
  2. `SignaturePadField` con `value` → montar de nuevo → no se llama a `onChange(null)` y el canvas pinta el dataURL;
  3. «Recibir»: cambiar el objeto `appointment` con el mismo id → km, notas y firma siguen;
  4. matrícula temporal de 25 caracteres → no se puede escribir más de 20; forzar un error sin campo → el banner lo muestra;
  5. elegir vehículo de la lista y firmar → la X pide confirmación;
  6. atrás con cambios → pide confirmación;
  7. tras crear con éxito → se cierra sin pasar por el formulario vacío.
- [ ] Docs: `docs/architecture/design-system.md` (ResponsiveModal fija el modo al abrir, SignaturePadField con `value`, ErrorBoundary de FormModal, respaldo de errores en el banner) y `docs/architecture/frontend.md` si describe `formSubmitHandler`.
- [ ] Changelog (Correcciones): «Nueva OT y Recibir vehículo: girar el móvil ya no borra lo escrito ni la firma, el formulario no se vacía solo, el gesto atrás pide confirmación y, si algo impide crear la orden, se indica qué es.»

## Fuera de alcance

- Borrador persistente, guardia de «Actualizar» y avisos push (T-0080).
- Duración de la sesión (T-0075).
- Backend.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **frontend**: `ResponsiveModal`, subida del estado de «Nueva OT», `SignaturePadField`, `TodayView`, «Recibir», errores visibles, `isDirty`, atrás, orden del reinicio y ErrorBoundary.
2. **qa**: los 7 tests y las suites de `workOrders`, `appointments`, `workflow`, `shared/ui` y `shared/forms`.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test -- workOrders appointments workflow shared/ui shared/forms
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local, Chrome con DevTools en modo móvil (390 px):
#  1. Nueva OT → rellenar todo y firmar → cambiar a 900 px de ancho (o girar en modo dispositivo) → sigue todo, también la firma
#  2. Repetir con Recibir vehículo desde Agenda y desde Hoy
#  3. Matrícula temporal: no deja escribir más de 20 caracteres
#  4. Elegir vehículo y firmar → X → pide confirmación; atrás del navegador → pide confirmación
# iPhone tras desplegar: Nueva OT → firmar → girar a horizontal y volver → sigue todo
```
