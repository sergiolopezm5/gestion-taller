# T-0033 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-05 · iteración 1 · opus/high

**Resultado:** hecho — alerta por tiempo en estado: límite por columna del tablero, insignia, primera en la columna, cabecera «N con alerta» y widget `workflow-alerts` en Inicio. Commit y merge a cargo del usuario.

**Cambios**
- `apps/backend/prisma/migrations/20261205120000_work_order_column_status_alert/` — migración aditiva: `WorkOrderColumn.alertAfterMinutes` (nullable).
- `apps/backend/src/work-orders/lib/status-alert.ts` — cálculo único de la alerta (lo usan tablero, lista, orden y widget).
- `apps/backend/src/work-orders/workflow/dto/update-work-order-column.dto.ts` — `alertAfterMinutes` de 5 min a 60 días; 400 en DELIVERED y CANCELLED.
- `apps/backend/src/work-orders/workflow/work-order-workflow.service.ts` — `updateColumn`, `listColumns`, `getBoard`, `toCard.statusAlert` y `compareCards` (alerta primero, por encima de la prioridad).
- `apps/backend/src/dashboard/dashboard.widgets.ts` — widget `workflow-alerts` y flag `hideWhenMissingFromSavedLayout`.
- `apps/backend/src/dashboard/dashboard.service.ts` — `resolveLayout` (flag) y `getWorkflowAlerts`.
- `apps/frontend/src/shared/lib/status-alert.ts` — `liveStatusAlert` recalcula la insignia con el `now` del tablero.
- `apps/frontend/src/shared/ui/status-badge.tsx` — componente nuevo: tonos neutral, info, success, warning, danger; icono opcional; texto visible.
- `apps/frontend/src/features/workflow/components/` — tarjeta, lista, cabecera de columna y diálogo «Columnas del tablero» (campo «Avisar tras», solo ADMIN).
- `apps/frontend/src/features/dashboard/components/workflow-alerts-widget.tsx` — widget nuevo.

**Decisiones**
- D-218: el reloj se reinicia en cada entrada al estado (A → B → A empieza de cero) — usa `statusChangedAt` tal cual, sin historial.
- D-219: widget nuevo, no amplía `workflow-status` (que excluía a recepción y administración); lo ven los 5 roles. Visible en Inicio sin personalizar; oculto en los personalizados aunque se pueda activar (`hideWhenMissingFromSavedLayout`).
- D-220: límite de 5 min a 60 días; DELIVERED y CANCELLED no lo admiten; DONE sí; facturadas nunca alertan; alerta al superar el límite, no al alcanzarlo; con alerta, la OT va primera.
- D-216 parcialmente sustituida por D-220 (estados finales sin alerta → DONE sí).

**Verificación**
- Backend: `pnpm build` ✅ · `jest work-orders dashboard` ✅ 104/104.
- Frontend: `pnpm build` ✅ · Vitest ✅ 67/67 · eslint de los ficheros tocados sin errores.
- `node scripts/docs/generate.mjs --check` ✅.
- Docker local ✅: límite de 5 min en Recibida: dos OT retrasadas quedan por encima de una URGENT, la más pasada primero; 400 con 4 min y en estados finales; 403 para MECHANIC; 404 con otro tenant; widget `total: 2`; al quitar el límite, la alerta desaparece.
- Corregido en el front: la alerta no salía en DONE; la insignia no aparecía el primer minuto tras superar el límite (comparaba minutos enteros, el backend compara milisegundos). Test que lo reproduce en `status-alert.test.ts`.

**Pendiente / riesgos**
- Fuera de alcance, candidatos a tarea nueva: alerta en la vista Hoy, en la TV y en el asistente de voz.
- Opcional: tono danger cuando se dobla el límite.
- Ya existía: `apps/backend/prisma/seed.ts:20` falla con Prisma 5.22 (`refId: null` en clave compuesta); el seed no crea el admin.
- Ya existía: suite completa del backend con 21 fallos (specs esqueleto de vehicles, customers y capacity; `security/tenant-isolation.spec.ts` recibe 401 en vez de 403/404, así que hoy no comprueba el aislamiento). Prioritario.
- Ya existía: `pnpm lint` del backend lleva `--fix` y reformatea ~140 ficheros; ya hay 17 errores.
- Incidente previo: qa borró `docker/postgres/` local y se perdieron los datos de desarrollo; el usuario sigue con una BD de prueba.
