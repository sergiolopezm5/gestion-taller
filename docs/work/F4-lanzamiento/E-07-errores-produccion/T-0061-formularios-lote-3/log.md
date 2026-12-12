# T-0061 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-12 · iteración 1 · Opus 5.5 (orquestador)

**Resultado:** hecho — 14 formularios del lote 3 en RHF + zod (`import-review-dialog` excepción D-385); `@MaxLength` en empresa, usuarios, iCloud; barrido `getErrorMessage` (D-388); security APTO; qa 16 ficheros de test nuevos. Sin commit ni merge (lo hace el usuario).

**Modelo:** Opus 5.5 (orquestador), esfuerzo high; agentes backend, frontend ×3, qa, security, docs-keeper.

**Plan aprobado:** `/Users/sergio/.claude/plans/t-0061-majestic-fern-of-9b18c389-1c94-4212-8d6e-f45829e72a4e.md`. Límites y horario compartido (orquestador) → backend ∥ front F1 (ajustes), F2 (usuarios), F3 (integraciones y editores pequeños) ∥ barrido `error.message` (orquestador) → qa → security → docs y verificación + Docker.

**Decisiones**
- D-385 · `import-review-dialog.tsx` es excepción documentada (usuario): selección de hasta 3000 filas sin envío con validación; ya usa `getErrorMessage` y `maxLength` 20 en la matrícula.
- D-386 · `card-customize-dialog.tsx` con esquema mínimo + banner, como D-379 (usuario).
- D-387 · Límites (usuario, los del prompt): empresa nombre 200, CIF 20, dirección 300, ciudad y provincia 100, CP 20, teléfono 50, email 254 (back solo `@MaxLength`; front «email o vacío»), pie de factura 2000; iCloud usuario 254, contraseña de app 8–100; contraseña de usuario 8–128; email de usuario 254. Columnas `text`: sin migración.
- D-388 · Barrido de cierre (usuario): todos los `error.message` en crudo de `src/features` pasan a `getErrorMessage`, también fuera del lote.

**Contrato front ↔ back** (orquestador): `settings/model/limits.ts` (`SETTINGS_LIMITS`), `users/model/limits.ts` (`USER_LIMITS`), `calendarIntegrations/model/limits.ts` (`ICLOUD_LIMITS`), `tv/model/limits.ts` (`DISPLAY_SCREEN_LIMITS`), `estimations/model/limits.ts` (`AI_SETTINGS_LIMITS`), `assistant/model/limits.ts` (+ modelo 120, clave 500), `planning/model/limits.ts` (`BAY_LIMITS` 60), `workflow/model/limits.ts` (`WORKFLOW_LIMITS` columna 80).
- Horario compartido (orquestador): `planning/model/weekly-schedule-schema.ts` (`addWeeklyScheduleIssues`, `weeklyScheduleEditorErrors`, `scheduleDayFieldPaths`) y `WeeklyScheduleEditor` con props opcionales `errors`, `onDayBlur`, `idPrefix` (aria-invalid por tramo y mensaje en su día).

**Progreso por fichero** (los agentes marcan lo hecho)
- orquestador: error.message en crudo → getErrorMessage en 20 ficheros fuera del lote (D-388: clientes, vehículos, agenda, materiales, dashboard, tablero, etiquetas, OT, trabajos); comentario de appointment-quick-create-modals sin `<form>` ✅
- front F1: settings/pages/settings-empresa-page.tsx ✅ (+ model/company-settings-form-schema.ts, hooks/use-unsaved-changes-guard.ts)
- front F3: assistant-settings-manager ✅ (RHF+zod, clave vacía tras guardar, reset sin secreto; esquema assistant-settings-form-schema.ts)
- front F1: settings/pages/settings-empresa-page.tsx ✅ (+ model/company-settings-form-schema.ts, hooks/use-unsaved-changes-guard.ts)
- front F3: ai-settings-manager ✅ (RHF+zod, URL válida si se rellena, clave vacía tras guardar; esquema ai-settings-form-schema.ts)
- front F3: calendar-migration-panel ✅ (formulario iCloud extraído a icloud-connect-form.tsx + icloud-connect-form-schema.ts; contraseña vacía tras conectar o fallar; import-review-dialog sin error.message crudo)
- front F3: display-screens-manager ✅ (alta con RHF+zod, nombre opcional como el servidor; tamaño en pulgadas queda inline como estaba)
- front F3: bays-manager ✅ (TextFormField + Select, bay-form-schema.ts)
- front F2: users/ ✅ (manager 300 l. + tenant-user-form-dialog 239 + tenant-user-planning-fields 133 + model/tenant-user-form-schema 103; RHF+zod, autorrelleno vía FormData→setValue, 409 email→campo; eslint/build/test OK)
- front F1: settings/pages/settings-agenda-page.tsx ✅ (+ model/agenda-settings-form-schema.ts)
- front F3: workflow-columns-dialog ✅ (filas en workflow-column-row.tsx con useInlineRowForm, workflow-column-form-schema.ts; WORKFLOW_LIMITS +alertMin/MaxMinutes)
- backend: DTO con límites/mensajes en settings, users, iCloud; DTO de display-screens extraídos; lote-3-limits.spec.ts ✅
- front F1: settings/pages/settings-apariencia-page.tsx ✅ (+ model/appearance-form-schema.ts)
- front F3: force-delete-work-order-dialog ✅ (confirmación validada en cliente en su campo, force-delete-form-schema.ts; servidor → banner)
- front F3: card-customize-dialog ✅ (esquema mínimo + banner, botón Guardar submit con form=, error de guardar/restablecer ahora visible)
- front F1: settings/pages/settings-cleanup-page.tsx ✅ (+ model/cleanup-form-schema.ts)
- front F3: verificación ✅ eslint limpio, pnpm build ok, pnpm test 1020/1020
- front F1: settings/components/company-logo-card.tsx ✅ (+ model/short-name-form-schema.ts)
- orquestador: clave de consulta de IA a queryKeys.aiSettings ✅
- orquestador (revisión): ajustes con form.reset(…, { keepDirtyValues: true }) al recargar; usuarios con maxLength en email (254) y contraseña (128) ✅
- orquestador: security APTO; P3 arreglado (la clave de IA y del asistente se vacía también si falla el guardado, como iCloud) ✅
- qa: 16 ficheros de test nuevos (+113 tests, suite 1020 -> 1134) + helper src/test/render-app.tsx; 2 arreglos de produccion: settings-agenda-page (fieldMap para weeklySchedule.<dia>.<tramo>.<campo>) y work-tab.tsx:243 (error.message crudo -> getErrorMessage); barrido hasAttemptedSubmit/<form> sin Form limpio.
- orquestador: hueco de qa cerrado: `weeklySchedule` sin tramo en usuarios va al banner (antes se perdía), con test que falla antes ✅

**Verificación (orquestador)**
- Backend: `pnpm build` ✅ · tests de los módulos 3729 ✅ / 22 fallan: las 21 de las 6 suites previas de dev (vehicles, customers, capacity.service, tenant-isolation) + `settings-logo.http`, intermitente bajo carga (aislado 30/30) · `lote-3-limits.spec.ts` 61 ✅.
- Frontend: `pnpm build` ✅ · Vitest 134 ficheros / 1135 ✅ · `pnpm lint` 1 error previo fuera del alcance (signature-pad); el de settings-empresa desaparece.
- `node scripts/docs/generate.mjs --check` ✅ (api-endpoints y frontend-map regenerados) · barrido: 0 `hasAttemptedSubmit`, 0 `<form>` fuera del patrón, 0 `error.message` en crudo.
- Docker local recreado: empresa 201 → `companyName`; hora 25:00 → `workdayStartTime` «Formato HH:MM»; usuario contraseña 129 → `password`; iCloud «pepe» → `username`; TV 81 → `name`; columna 81 → `name`; TV sin token → 401.

**Pendiente / riesgos**
- Registros de producción más largos que los límites nuevos (empresa, pie): error en su campo al editar (D-376).
- Sin prueba en navegador real ni en Safari (autorrelleno del Llavero en usuarios: protegido con `syncAutofill`, solo jsdom).
- Huecos de qa: renombrar elevador por `prompt` sin maxLength (el 60 salta en el servidor, al banner); `Switch` descarta `aria-label` (previo, interruptores de día sin nombre accesible).
- Deuda backend previa: prettier en `display-screens.*` y DTO de usuario; 21 tests rojos en dev.
