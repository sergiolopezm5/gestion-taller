# T-0080 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-14 · iteración 1 · opus/high (plan) + frontend, qa, security

**Resultado:** hecho — borrador de «Nueva OT» y «Recibir vehículo» (firma incluida), guardia al actualizar la app y al salir con cambios. Cierra E-09. Falta probar en iPhone.

**Cambios**
- `shared/forms/form-draft-storage.ts` (nuevo) — clave `gt-draft:v1:<tenantId>:<userId>:<form>[:<scopeId>]`; al leer comprueba versión, esquema, usuario, taller y caducidad de 24 h; JSON corrupto se borra; control de cuota; quita campos de tipo token. `clearUserDrafts`, `purgeExpiredDrafts`, `purgeDraftsOnSignIn`, `block/unblockDraftWrites`.
- `shared/forms/use-form-draft.ts` (nuevo) — `useFormDraft`: debounce 500 ms, `visibilitychange→hidden`, `pagehide`, desmontar, cerrar o cambiar de clave. Devuelve `restore`, `flush`, `clear`, `restoredAt`, `signatureDropped`.
- `shared/forms/open-forms.ts` (nuevo) — registro global de formularios con cambios y su `flush`.
- `shared/ui/draft-restored-notice.tsx` (nuevo) — «Recuperado el borrador de las HH:MM» con «Empezar de cero»; si la firma no cupo, pide volver a firmar.
- `shared/ui/responsive-modal.tsx` — prop `draft`; se registra en `open-forms`; descartar con confirmación borra el borrador.
- `shared/ui/modal-navigation-guard.tsx` — con borrador, «¿Salir?»; salir guarda el borrador y no lo borra.
- `features/workOrders/hooks/use-create-work-order-form.ts`, `features/workflow/pages/workflow-page.tsx` — «Nueva OT» restaura al abrir (también si se monta ya abierto: F5 o vuelta del login) y borra al crear.
- `features/appointments/components/receive-vehicle-dialog.tsx` — un borrador por cita; se descarta si la cita no está en SCHEDULED/CONFIRMED o cambió su `workOrderId`; se borra al recibir.
- `features/auth/model/auth-store.tsx` — logout: borra borradores del usuario y bloquea escrituras antes del primer await (P2 de security, con test); logout de otra pestaña igual; login desbloquea; al entrar purga caducados y de otros talleres; sesión caducada no borra.
- `shared/ui/app-update-notice.tsx` — «Actualizar» pide confirmación si hay formularios con cambios y hace flush; «Ahora no» vuelve a ofrecer.
- `shared/pwa/use-sw-navigate.ts` — flush antes de navegar por aviso push.
- `components/ui/alert-dialog.tsx` — `z-50` → `z-[80]`, por encima del toast (`z-[70]`).
- `test/setup.ts` — borra `gt-draft:*` tras cada test. `test/auth-mock.ts` (nuevo).
- Tests nuevos: `shared/forms/{form-draft-storage,open-forms,use-form-draft}.test`, `shared/ui/{app-update-notice,responsive-modal-draft,draft-restored-notice}.test.tsx`, `shared/pwa/use-sw-navigate.test.tsx`, `receive-vehicle-draft.test.tsx`, `create-work-order-draft.test.tsx`; ampliados `auth-store.test.tsx` y `after-login.test.ts`.
- Correcciones del orquestador sobre el primer código: no restauraba al montar ya abierto; no volvía a guardar tras «Empezar de cero».

**Decisiones**
- D-441 a D-445 (`decisions/LOG.md`). Cifrado del borrador descartado por ahora (security: innecesario con D-429 y el P2 corregido).

**Verificación**
- `pnpm lint` ✅ · `pnpm build` ✅
- vitest completo: 161 ficheros, 1340/1340 ✅
- `node scripts/docs/generate.mjs --check` ✅
- qa: LISTO · security: APTO (SEC-57 aceptado; P2 corregido y con test)
- Docker local levantado con la rama.

**Pendiente / riesgos**
- Firma en canvas real y en iPhone: solo tras desplegar.
- Firma recuperada no ligada a cliente ni vehículo: si se cambian después, la OT sale con esa firma. Ya pasaba antes; propuesta de tarea futura.
- Restaurar cliente o vehículo ya borrado: el servidor da error al enviar.
- Commit y merge de `feat/T-0080-borrador-ot-y-recepcion`: a cargo del usuario.
