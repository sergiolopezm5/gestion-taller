# T-0058 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-12 · iteración 1 · Opus 5.5/alto

**Resultado:** hecho — base de formularios RHF 7.93 + zod 4.6 + @hookform/resolvers 7: error por campo, validación al salir del campo, foco y scroll al primer error, contador N/máx., banner `role=alert` arriba del modal; backend con `createValidationPipe()` y 400 `{ message[], errors[{field, constraint, message}] }` en español. Pilotos: cita, cliente, login. Aprobada por el usuario. Sin commit ni merge (usuario).

**Cambios**
- `apps/backend/src/common/pipes/validation.pipe.ts` (+ spec) — pipe compartido; 119 `new ValidationPipe` sustituidos en 46 ficheros (controllers y algunos spec).
- `apps/backend/src/customers/dto/{create,update}-customer.dto.ts` — `@MaxLength` (+ `customer-limits.spec.ts`).
- Orquestador: un `message` propio del decorador solo se usa si no nombra la propiedad (los antiguos en inglés técnico dan el genérico).
- `apps/frontend/src/components/ui/form.tsx` + `use-form-field.ts` — `FormField`/`TextFormField`.
- Primitivas `input`, `textarea`, `select`, `switch`: estado `aria-invalid`. `duration-input`.
- `apps/frontend/src/shared/forms/{focus-first-error,server-errors,submit,zod-es}.ts`.
- `shared/api`: `http-client` `getErrorMessage` y `ApiError.message` prefieren `errors[]`.
- `responsive-modal`: banner de error arriba.
- Pilotos: `create-customer-form` (+ `model/limits.ts`, `customer-schema.ts`); `login-form` (+ `model/login-schema.ts`); `appointment-form` (552 → 392 líneas; + `model/appointment-form-schema.ts`, `lib/appointment-form-model.ts` con `mapAppointmentServerPath`, `components/appointment-quick-create-modals.tsx`).
- `planned-services-editor` (props `errors` y `onRowBlur`), `visits-editor` (`aria-invalid` en el día), `schedule-page` pasa `onServerError`.
- Tests nuevos: focus-first-error, zod-es, server-errors (23), responsive-modal-error, form, login-form, create-customer-form, appointment-form.

**Decisiones** (D-373 a D-377; D-370 a D-372 ya eran de T-0063)
- D-373 · Pipe compartido `createValidationPipe()` por controller, no global todavía; T-0047 lo hará global con `forbidNonWhitelisted` — hacerlo global ahora mezcla los bodies sin DTO de T-0047 (SEC-03). ADR 0009.
- D-374 · RHF 7 + zod 4 + resolvers 7; `mode: onTouched`, `shouldFocusError: false` y `focusFirstError` en orden del DOM con `scrollIntoView` center — el foco de RHF sigue el orden de registro, solo vale con refs nativos y no centra. ADR 0009.
- D-375 · Mensajes zod en español con `z.locales.es()` de respaldo y mapa propio con el tono del backend («Obligatorio», «Máximo N caracteres») sin nombre de campo — mismo mensaje bajo el campo venga del cliente o del servidor. ADR 0009.
- D-376 · Límites del cliente en el DTO: nombre y contacto 200, NIF 20, teléfonos 50, email 254, dirección 300, ciudad y provincia 100, CP 20, país 60, notas 2000; sin migración (columnas `text`). El contador necesita un límite alineado con el backend. ADR 0009.
- D-377 · Formularios sin migrar: `getErrorMessage` da el primer `errors[].message` en español más «(y N más)»; un `message` propio del DTO que nombra la propiedad no se usa bajo el campo. ADR 0009.

**Verificación**
- Backend: `pnpm build` ✅ · `pnpm test` 3223 ✅ / 21 fallan en 6 suites (customers.service/controller, vehicles.service/controller, capacity.service, security/tenant-isolation): los mismos 21 en `dev` limpio (deuda previa, verificada en worktree).
- Frontend: `pnpm build` ✅ · Vitest 77 ficheros / 682 tests ✅ · `server.test.cjs` 7/7 ✅ · `pnpm lint` global 12 errores + 1 aviso, igual que `dev`; ficheros tocados limpios.
- `node scripts/docs/generate.mjs --check` ✅.
- Docker local recreado: `POST /auth/login` con email mal y contraseña de 130 caracteres → 400 con `errors[]` «Email no válido», «Máximo 128 caracteres».
- QA encontró un bug y se corrigió con test de regresión: al salir del nombre de servicio vacío no se marcaba el error (`trigger('jobs.N')` no deja errores en RHF 7.93; ahora `jobs.N.name`). Además `aria-describedby` ya no apunta a descripción/contador inexistentes.
- Manual: aprobada por el usuario.

**Pendiente / riesgos**
- Clientes con datos más largos que los nuevos límites tendrán que acortarlos al editar (error en su campo).
- `node_modules` del front enlazado a un store de pnpm de una sesión anterior (instalado con `--store-dir`): conviene un `pnpm install` normal.
- Errores 400 de campos temporales de la cita sin elemento propio caen en `vehicleId`/`customerId`.
- Inventario: `CreateTenantUserDto.password` sin `@MaxLength(128)` (para T-0061); ajuste de stock repetido 3 veces (T-0060); la mayoría de DTO sin `@MaxLength` (cada lote los añade).
- Quick-create de la cita sin test propio.
- 40 avisos de prettier previos en controllers tocados (no se reformatearon).
- Modelo y esfuerzo: Opus 5.5 · alto (orquestador); agentes feature-analyst, backend, frontend, qa.
