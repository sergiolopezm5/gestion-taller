---
id: T-0033
titulo: Alerta por tiempo en estado de la OT (límite configurable por estado)
fase: F5-features
tipo: feature
feature: F-WF
prioridad: P2
estado: preparado
creado: 2026-12-05
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa]
rama: feat/T-0033-alerta-tiempo-en-estado
depende_de: []
---

# T-0033 · Alerta por tiempo en estado de la OT

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0033`.
¿Por qué esta configuración? Full-stack con migración (columna nueva en `WorkOrderColumn`), cambia el orden del tablero y toca el panel de inicio; plan para aprobar antes de escribir.

## Objetivo

Cada estado del tablero tiene un **límite de tiempo configurable** (p. ej. «Recibida: 3 h»). Cuando una OT lleva en su estado actual más que ese límite, se muestra una **alerta** en su tarjeta (tablero y lista), pasa a ser **la primera de su columna**, y el panel de Inicio la lista. Sin límite configurado, no hay alerta (comportamiento actual).

El tiempo en el estado actual **ya existe**: `WorkOrder.statusChangedAt` (se actualiza en cada cambio, `work-order-status.service.ts:166`) y hoy se enseña en días en las tarjetas. No hace falta un modelo nuevo de seguimiento: sirve el historial (`WorkOrderStatusHistory`) para consultas futuras.

## Decisiones tomadas (D-216, D-217)

- Alcance: **tablero, lista y panel de inicio**. Sin notificaciones fuera de pantalla (correo/push): fuera de alcance.
- El reloj corre desde que entra en el estado **siempre**, aunque la OT esté esperando piezas o aprobación (no se pausa).

## Contexto mínimo (leer solo esto)

- `docs/product/features.md` F-WF; `docs/architecture/design-system.md` (tokens de alerta/`destructive`/`warning`); `docs/architecture/security.md` (tenant).
- `apps/backend/prisma/schema.prisma:362-379` — `WorkOrderColumn` (una por estado, `mappedStatus`): ahí va el límite. `WorkOrder.statusChangedAt` en `:297`.
- `apps/backend/src/work-orders/workflow/work-order-workflow.service.ts:125-145` (`listColumns`), `:150-175` (`updateColumn`), `:283-290` (tablero: `toCard` + `compareCards`), `:455-478` (`compareCards`: estado → prioridad → fecha prometida → más tiempo en el estado) y `dto/update-work-order-column.dto.ts` (hoy solo `name` e `isArchived`).
- `apps/frontend/src/features/workflow/components/workflow-columns-dialog.tsx:42-148` — ajustes de cada estado (nombre, ocultar); aquí va el límite. `model/types.ts:27-34` (tipos de columna y payload).
- `apps/frontend/src/features/workflow/components/work-order-workflow-card.tsx:226` (`daysInStatus`) y `workflow-list-view.tsx:125` (`daysSince … d`) — dónde se muestra hoy el tiempo en estado; `workflow-board-view.tsx` para la cabecera de columna.
- `apps/backend/src/dashboard/dashboard.service.ts:332` (`getWorkflowStatus`) y `dashboard.widgets.ts:100` (widget `workflow-status`); front `features/dashboard/components/dashboard-widgets.tsx`.
- `apps/frontend/src/shared/ui/duration-input.tsx` — primitiva para introducir horas y minutos.
- Vista «Hoy» y la TV no cambian salvo que salga gratis (ver Fuera de alcance).

## Requisitos / criterios de aceptación

- [ ] **Schema**: `WorkOrderColumn.alertAfterMinutes Int?` (nulo = sin alerta), migración aditiva y `prisma generate`. Las columnas existentes quedan sin límite.
- [ ] **API**: `PATCH /work-orders/workflow/columns/:id` acepta `alertAfterMinutes` (entero ≥ 5 y ≤ 60 días en minutos, o `null` para quitarlo), con class-validator, solo ADMIN (como hoy); `GET …/columns` y el tablero lo devuelven. `tenantId` del JWT en toda query; el id de columna se verifica contra el tenant.
- [ ] **Cálculo único en backend**: cada tarjeta del tablero y de la lista trae `statusAlert: { overdue: boolean, minutesInStatus: number, limitMinutes: number | null }` (o equivalente), calculado con la hora del servidor y `statusChangedAt`. Los estados finales (`DELIVERED`, `CANCELLED`) y las OT facturadas nunca alertan, aunque la columna tenga límite (no se permite configurarlo en ellos: 400 y campo oculto en la interfaz). El front no recalcula el límite.
- [ ] **Orden**: en `compareCards`, dentro de cada estado, las OT con alerta van **antes** que las demás (por encima de la prioridad), y entre ellas la que más tiempo lleva pasada de límite primero. El resto del orden no cambia. Test unitario de `compareCards`.
- [ ] **Tarjeta (tablero y lista)**: insignia de alerta con token semántico (p. ej. «3 h 20 min · límite 3 h») y el icono de reloj; accesible (texto, no solo color). Se mantiene el «N d» actual cuando no hay alerta.
- [ ] **Cabecera de columna**: contador de OT con alerta («2 con alerta») cuando haya.
- [ ] **Ajustes de estado**: en `workflow-columns-dialog.tsx`, por cada estado activo un campo «Avisar tras» con `DurationInput` (horas y minutos) y botón para quitarlo; guarda como el nombre (al salir del campo) y muestra errores del servidor. Los estados finales no lo muestran.
- [ ] **Panel de Inicio**: el widget `workflow-status` (o uno nuevo `workflow-alerts`, decidir en el plan sin romper la configuración de widgets de los usuarios) lista las OT con alerta (matrícula, estado, tiempo, enlace a la OT), ordenadas por tiempo pasado de límite, con tope y «ver todas» que lleva al tablero. Sin alertas, no ocupa espacio o dice «Sin alertas».
- [ ] **Actualización**: la alerta aparece sin recargar manualmente cuando se cruza el límite (reutilizar el refresco periódico del tablero; si no existe, recalcular en cliente con `now` ya presente en las tarjetas solo para la insignia, sin cambiar el orden hasta el siguiente refresco; anotarlo en el log).
- [ ] **Permisos**: ver alertas: A, R, AD, M como el tablero; configurar el límite: solo ADMIN/SUPERADMIN.
- [ ] Tests backend: cálculo con y sin límite, justo en el límite (no alerta hasta superarlo), estados finales, orden de `compareCards`, validación del DTO, aislamiento por tenant (otra columna de otro tenant → 404). Frontend (vitest, lógica pura): formateo de la insignia y conteo por columna.
- [ ] Docs: `node scripts/docs/generate.mjs`; fila F-WF de `product/features.md`; glosario («alerta por tiempo en estado»).
- [ ] Changelog (Sin publicar): «Alertas por tiempo en estado: configura en los ajustes de cada estado cuánto puede estar una OT (p. ej. «Recibida: 3 h»). Al superarlo, la tarjeta se marca, sube al principio de su columna y aparece en Inicio».

## Fuera de alcance

- Notificaciones fuera de pantalla (correo, push, SMS).
- Pausar el reloj por motivos de espera (D-217).
- Informes de tiempo acumulado por estado a partir del historial.
- Vista «Hoy», TV y asistente de voz (anotar en el log si se pueden añadir después).
- Límites por prioridad, por cliente o por usuario.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ¿Un cambio de estado de ida y vuelta (A → B → A) reinicia el reloj? Propuesta: sí, es `statusChangedAt` tal como está hoy.
- Widget: ampliar `workflow-status` o crear `workflow-alerts` (propuesta: nuevo, desactivado por defecto para los usuarios que ya personalizaron su Inicio, activado para los demás).

## Plan sugerido por agente

1. **backend**: migración, DTO y `updateColumn`, `listColumns`, `statusAlert` en tarjetas y lista, `compareCards`, datos del widget de Inicio; tests.
2. **frontend**: tipos, `workflow-columns-dialog` con el límite, insignia en tarjeta y lista, contador de columna, widget de Inicio; tests de lógica pura.
3. **qa**: regresión del tablero y de ajustes; prueba en Docker local (poner límite de 1 min en «Recibida», esperar y comprobar insignia, orden y Inicio; levantar los stacks y dar comandos antes de preguntar si se cierra).

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm build && pnpm test -- work-orders dashboard
cd ../frontend && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
```
