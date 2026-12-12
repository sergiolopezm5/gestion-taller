---
id: T-0058
titulo: Base de formularios con react-hook-form + zod, FormField y errores del servidor por campo (pilotos: cita, cliente, login)
fase: F4-lanzamiento
tipo: refactor
feature: F-CFG
prioridad: P1
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [feature-analyst, backend, frontend, qa]
rama: feat/T-0058-base-formularios
depende_de: [T-0057]
---

# T-0058 · Base de formularios: RHF + zod, FormField y errores por campo

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0058`.
¿Por qué esta configuración? Refactor transversal que fija el patrón de los 51 formularios; lleva ADR.

## Objetivo

Hoy, cuando un formulario no valida, aparece un texto pequeño al final, a menudo en inglés. Al terminar esta tarea:
- cada campo que falla se marca en rojo y dice qué le pasa;
- se valida al salir del campo;
- al guardar, la app hace foco en el primer error y se desplaza hasta él;
- los campos con límite enseñan «N/máx.» y no dejan pasar de ahí;
- los errores del servidor llegan en español y en su campo.

Esta tarea deja la base, la documenta y migra tres formularios piloto. El resto va en T-0059 a T-0061.

## Contexto mínimo (leer solo esto)

- `docs/architecture/frontend.md:29` (objetivo de FormField + RHF + zod) y `docs/architecture/design-system.md:112` (FormField pendiente).
- `apps/frontend/src/components/ui/{input,textarea,label}.tsx` — sin estilo de error.
- `apps/frontend/src/shared/ui/responsive-modal.tsx:113,143` — error del servidor al final del cuerpo con scroll; `form-modal.tsx:7` es un alias.
- `apps/frontend/src/shared/api/http-client.ts:79-97` — `getErrorMessage` (solo `message[0]`).
- Controles con `invalid` que ya existen: `shared/ui/duration-input.tsx`, `shared/ui/entity-picker.tsx`, `VehiclePicker`.
- `apps/frontend/src/shared/ui/char-count.tsx` — creado en T-0057.
- Pilotos:
  - `features/appointments/components/appointment-form.tsx` (553 líneas, `useState` y `hasAttemptedSubmit`), con `workOrderServices/components/planned-services-editor.tsx` y `planning/components/visits-editor.tsx` (arrays);
  - `features/customers/components/create-customer-form.tsx`;
  - `features/auth/components/login-form.tsx`.
- Backend: cada controller crea `new ValidationPipe({ transform: true, whitelist: true })` (p. ej. `appointments.controller.ts:28`), sin `exceptionFactory`; los mensajes son los de class-validator en inglés. T-0047 (borrador) quiere el pipe global.
- Patrón hecho a mano que conviene respetar: `features/users/components/tenant-users-manager.tsx:114,136,502-511`.

## Requisitos / criterios de aceptación

- [ ] ADR `docs/decisions/0009-formularios-rhf-zod.md`, escrito por `feature-analyst`: librería, modo de validación, mapeo de errores del servidor, mensajes en español, cómo se definen los límites (zod alineado con `@MaxLength` del DTO) y la estrategia de migración por lotes.
- [ ] Dependencias en `apps/frontend`: `react-hook-form`, `zod` y `@hookform/resolvers`. Comprobar compatibilidad con React 19.
- [ ] `components/ui/form.tsx` con el patrón shadcn: `Form`, `FormField`, `FormItem`, `FormLabel`, `FormControl`, `FormDescription` y `FormMessage`, más el contador (`CharCount`) cuando el esquema tiene `max`. Con `aria-invalid`, `aria-describedby` e `id`s enlazados, y solo tokens semánticos.
- [ ] `Input`, `Textarea`, `Select` y los pickers compartidos se ven en estado de error con `aria-invalid` (`border-destructive` y anillo de foco de error).
- [ ] Modo `onTouched`: valida al salir del campo y, después, al escribir. Al enviar: `shouldFocusError` más una utilidad `focusFirstError` que hace `scrollIntoView({ block: 'center' })` dentro del contenedor con scroll del `ResponsiveModal` o de la página, también con controles que no son nativos (pickers, switches).
- [ ] `ResponsiveModal` y `FormModal`: el error general va **arriba** del cuerpo, con `role="alert"`, y se desplaza hasta él al aparecer.
- [ ] Backend: `common/pipes/validation.pipe.ts` con la fábrica `createValidationPipe()` (`transform` y `whitelist`, igual que hoy). Su `exceptionFactory` devuelve `400 { message: string[], errors: [{ field: 'slots.0.label', constraint: 'maxLength', message: 'Máximo 200 caracteres' }] }`, con mensajes en español para las restricciones habituales (`isNotEmpty`, `isString`, `maxLength`, `minLength`, `isEmail`, `isInt`, `min`, `max`, `matches`, `isEnum`, `isUUID`, `isDateString`) y las rutas anidadas. `message` se mantiene por compatibilidad. Se sustituyen todos los `new ValidationPipe(...)` de los controllers (cambio mecánico; reglas 3 y 7). Coordinar con T-0047 y anotar en el LOG.
- [ ] Frontend: `shared/forms/server-errors.ts` con `applyServerErrors(form, error, fieldMap?)`: lleva `errors[].field` al campo del formulario (rutas de array incluidas) y deja en el banner lo que no tenga campo. `getErrorMessage` prefiere los mensajes en español.
- [ ] Pilotos migrados (cita con arrays de servicios y visitas, cliente y login): esquema zod, límites con `maxLength` y contador, foco en el primer error y errores del servidor por campo. Sin regresiones en los avisos de «sin contacto» y «agenda ocupada» de la cita.
- [ ] Tests:
  - backend: el pipe da `errors[]` en español con la ruta anidada;
  - front: `applyServerErrors`, `focusFirstError`, y en cada piloto el error al salir del campo, el foco en el primer error al enviar y el contador en el límite.
- [ ] Docs:
  - patrón en `docs/architecture/frontend.md` y `design-system.md` (quitar «FormField pendiente»);
  - `docs/architecture/backend.md` (pipe compartido);
  - lista de los formularios que faltan, en el README de E-07, para afinar T-0059 a T-0061.
- [ ] Changelog (Mejorado): «Formularios: cada campo marca su error en el momento, y al guardar te lleva al primero que falla.»

## Fuera de alcance

- Migrar los demás formularios (T-0059 a T-0061).
- Hacer el pipe global y revisar los DTO sin validación (T-0047).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna de producto (D-357 y D-358). El ADR fija los detalles técnicos.

## Plan sugerido por agente

1. **feature-analyst**: ADR y lista de formularios con su DTO y límites.
2. **backend**: `createValidationPipe`, mensajes en español y sustitución en los controllers.
3. **frontend**: `form.tsx`, estados de error de las primitivas, `focusFirstError`, banner arriba, `applyServerErrors` y los tres pilotos.
4. **qa**: tests.

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test
npx eslint src/common/pipes   # sin --fix; el resto de controllers, eslint sin --fix sobre los tocados
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local: cita con un nombre largo, sin vehículo, sin fecha → foco en el primero; login vacío; cliente con email mal escrito
```
