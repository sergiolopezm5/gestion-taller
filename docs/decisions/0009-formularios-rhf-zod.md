# 0009 · Formularios con react-hook-form + zod y errores por campo

**Fecha:** 2026-12-12 · **Estado:** aceptada (T-0058, épica E-07; D-357, D-358, D-373 a D-377)

## Contexto
- En producción, cuando un formulario no valida, el error sale como un texto escueto al final del modal y a menudo en inglés («slots.0.label must be shorter than or equal to 120 characters»). Diagnóstico en `docs/work/F4-lanzamiento/E-07-errores-produccion/README.md` (puntos 1, 2 y 4).
- Hay unos 51 formularios con `useState` por campo, sin componente FormField, sin validación al salir del campo, sin foco en el primer error y sin contador de caracteres. Cada uno valida a su manera y muchos no reflejan los límites del backend (`@MaxLength`), así que el usuario se entera al guardar.
- El backend usa `new ValidationPipe({ transform: true, whitelist: true })` por controller (119 usos en 46 ficheros). Responde un `400` con `message: string[]` en inglés y la ruta del campo mezclada en el texto. `getErrorMessage` (`shared/api/http-client.ts`) enseña solo `message[0]`.
- **D-357** fija la base: react-hook-form + zod para todos los formularios. **D-358** fija el comportamiento: el error en su campo y en español, validación al salir del campo, foco y scroll al primer error, y contador en los campos con límite.

## Decisión

1. **Librerías** (D-374): `react-hook-form` 7 (≥ 7.93, sus peers aceptan React 19), `zod` 4 y `@hookform/resolvers` 7 (`zodResolver`). El esquema zod es la única fuente de las reglas del cliente y de los tipos del formulario (`z.infer`).

2. **Modo de validación**: `mode: 'onTouched'`. El campo se valida al salir de él la primera vez y, desde entonces, en cada cambio. Al enviar se valida todo.

3. **Foco en el primer error** (D-374): `shouldFocusError: false`. En el `onInvalid` de `handleSubmit`, y también tras aplicar los errores del servidor, se llama a `focusFirstError(formElement)` (`shared/forms/focus-first-error.ts`). Dentro de un `requestAnimationFrame`, busca el primer `[aria-invalid="true"]` (o `[data-invalid]`) **en el orden del DOM**, le da el foco con `preventScroll` y llama a `scrollIntoView({ block: 'center' })`. Funciona igual en el cuerpo con scroll del modal que en `<main>`.
   - Por qué no el de RHF: sigue el orden de registro y no el visual, solo funciona con refs nativos (falla con pickers, switches y selectores propios) y no centra el campo.

4. **Componentes** (`components/ui/form.tsx`, patrón shadcn): `Form`, `FormField`, `FormItem`, `FormLabel` (en tono de error si el campo falla), `FormControl` (pone `id`, `aria-invalid` y `aria-describedby` hacia la descripción, el mensaje y el contador), `FormDescription`, `FormMessage` y `FormCharCount` (reutiliza `shared/ui/char-count.tsx`).
   - Atajo **`TextFormField`** (`label`, `name`, `max`, `multiline`): pone `maxLength`, el contador y el mensaje. Es el caso más común y quita código repetido.
   - Los controles compartidos (`Input`, `Textarea`, `Select`, `Switch`) pintan el error con `aria-[invalid=true]:border-destructive` y el anillo de foco `ring-destructive`. Los controles compuestos (`EntityPicker`, `DurationInput`, `VehiclePicker`, `TimeInput`) reenvían `aria-invalid` a su elemento enfocable.

5. **Contrato del `400` del backend**:
   ```
   { statusCode: 400, error: 'Bad Request',
     message: string[],                                   // los de siempre (compatibilidad)
     errors: [{ field, constraint, message }] }           // nuevo
   ```
   - `field`: ruta con puntos, también en anidados y arrays (`slots.0.label`, `jobs.1.name`).
   - `errors[].message`: en español y sin el nombre del campo («Obligatorio», «Máximo 200 caracteres», «Email no válido»), para pintarlo bajo el campo. Si el decorador del DTO trae un `message` propio, se usa solo si no nombra la propiedad (los antiguos, tipo «workdayStartTime must be in HH:MM format», no valen bajo un campo y dan el genérico).

6. **Pipe compartido, por controller** (D-373): `createValidationPipe()` (`apps/backend/src/common/pipes/validation.pipe.ts`) sustituye cada `new ValidationPipe({ transform, whitelist })` con las mismas opciones, más un `exceptionFactory` que aplana los `ValidationError` hijos y traduce los constraints. **T-0047** lo hará global (`app.useGlobalPipes(createValidationPipe())`) junto con `forbidNonWhitelisted`.

7. **Errores del servidor en el formulario**: `applyServerErrors(form, error, fieldMap?)` (`shared/forms/server-errors.ts`).
   - Para cada `errors[]` cuyo campo existe en el formulario hace `setError(path, { type: 'server', message })`.
   - `fieldMap` traduce rutas del DTO a rutas del formulario: un objeto, una función ruta → ruta, o `null` para mandar todo al banner. Ejemplo: en la cita, `slots.i.*` → `visits.<índice original>`.
   - Devuelve el texto del banner con lo que no tiene campo, o `undefined` si no queda nada.
   - El banner va **arriba** del cuerpo del modal (`ResponsiveModal` y `FormModal`), con `role="alert"`, y el cuerpo sube hasta él cuando aparece. Si además hay errores de campo, `focusFirstError` lleva después al primero.
   - Formularios aún sin migrar (D-377): `getErrorMessage` da el primer `errors[].message` en español, más «(y N más)». Si no hay `errors`, se queda como antes.

8. **Mensajes en español en el front** (D-375): `z.config(z.locales.es())` como respaldo, más un mapa propio (`shared/forms/zod-es.ts`) con el mismo tono que el backend: «Obligatorio», «Máximo N caracteres», «Email no válido».

9. **Límites**: el esquema zod usa **constantes por feature** (p. ej. `CUSTOMER_LIMITS` en `features/customers/model/`) alineadas con el `@MaxLength` del DTO. El mismo número alimenta `.max()` en zod y el `max` de `TextFormField`. **Si el DTO no tiene límite, se añade en el backend en la misma tarea** (con holgura, como D-376 en el cliente). Si la columna es `text`, no hace falta migración.

10. **Editores de arrays compartidos** (`PlannedServicesEditor`, `VisitsEditor` y similares): siguen **controlados** (`value` / `onChange`), porque los usan varios formularios y diálogos. El formulario los conecta con `Controller` y les pasa sus errores desde `formState.errors` con una prop opcional (`errors`). Quien no la pasa sigue funcionando igual.

## Alternativas descartadas
- **Seguir con `useState` y validar a mano**: es lo que tenemos y lo que falla. Cada formulario reinventa la validación, el foco y el mapeo de errores, y no hay forma de garantizar el mismo comportamiento en 51 sitios.
- **Formik**: más pesado, re-renderiza el formulario entero en cada tecla, poco mantenido y sin integración de primera con zod 4.
- **valibot**: más ligero que zod, pero con menos ecosistema (`@hookform/resolvers`, ejemplos, locales) y menos conocido. El peso de zod 4 no importa en esta app.
- **Pipe global ya, en T-0058**: mezcla esta tarea con los bodies sin DTO y con `forbidNonWhitelisted` de T-0047 (SEC-03), que necesitan su propia revisión de seguridad. Por controller el comportamiento es idéntico al de hoy y el paso a global es mecánico.

## Consecuencias
- (+) Un solo patrón: el error sale en su campo, en español y en el momento. Al guardar, el usuario va al primer campo que falla. Los campos con límite llevan contador y no dejan escribir de más.
- (+) El contrato `errors[]` sirve también para los formularios sin migrar (banner en español) y para el asistente.
- (+) `message[]` se mantiene: ningún cliente actual se rompe.
- (−) Tres dependencias nuevas en el front.
- (−) Añadir `@MaxLength` donde faltaba puede impedir guardar registros antiguos más largos hasta que se acorten. El error sale en su campo y los límites se ponen con holgura.
- (−) Hasta terminar T-0061 convivieron los dos patrones. Desde T-0061 todos los formularios siguen este, salvo la revisión de importación ICS (D-385).
- (−) Los formularios con estado derivado (la cita: duración de la primera visita, título calculado) necesitan `watch`/`setValue` con cuidado. El primer piloto es la cita precisamente por eso.

## Migración por lotes
| Lote | Tarea | Alcance |
|---|---|---|
| Base y pilotos | T-0058 | `form.tsx`, utilidades de `shared/forms/`, pipe, ADR. Pilotos: cita (`appointment-form.tsx`), cliente (`create-customer-form.tsx`) y login (`login-form.tsx`) |
| 1 | T-0059 | Taller diario: OT, servicios, mano de obra, materiales de OT, vehículo, agenda, recepción, fichajes, asistente |
| 2 | T-0060 | Compras, inventario, materiales, proveedores y plantillas |
| 3 | T-0061 | Ajustes y resto. Al cerrar no queda ningún `<form>` fuera del patrón |

El inventario por formulario (fichero, DTO, límites y lote) está en `docs/work/F4-lanzamiento/E-07-errores-produccion/README.md`, sección «Formularios por migrar».

## Receta: migrar un formulario
1. **Límites**: abre el DTO del endpoint. Por cada campo de texto libre sin `@MaxLength`, añádelo en el backend (con holgura y en create y update). Crea o amplía la constante de límites de la feature (`<FEATURE>_LIMITS`).
2. **Esquema**: escribe el esquema zod en `features/<x>/model/<x>-form-schema.ts` con las reglas del DTO (obligatorios, `.max(LIMITS.x)`, email, números) y las reglas de negocio del front en `superRefine`, poniendo cada error en su ruta (`ctx.addIssue({ path: ['jobs', i, 'name'], … })`). Tipo con `z.infer`.
3. **Formulario**: `useForm({ resolver: zodResolver(schema), mode: 'onTouched', shouldFocusError: false, defaultValues })`. Envuélvelo en `<Form {...form}>`. Usa `form.reset(...)` en lugar de los `useEffect` que reiniciaban cada `useState`.
4. **Campos**: `TextFormField` para texto. `FormField` + `FormControl` para el resto (select, switch, pickers). Los editores de arrays compartidos, con `Controller` y su prop `errors`. Quita los `useState` de campos y los «hasAttemptedSubmit».
5. **Enviar**: `form.handleSubmit(onValid, () => focusFirstError(formRef.current))`. El `onSubmit` que llega por props pasa a devolver una promesa. En el `catch`: `const banner = applyServerErrors(form, error, fieldMap)`, entrega `banner` al `errorMessage` del modal y llama a `focusFirstError`.
6. **Avisos que no son errores** (confirmaciones, «agenda ocupada», «sin contacto»): se quedan como estaban, después de validar.
7. **Tests** (jsdom, D-325): error al salir de un campo, foco en el primer error al enviar, contador en el límite y un `400` con `errors[]` que acaba en su campo.
8. **eslint sin `--fix`** sobre los ficheros tocados y `pnpm build` del front. Si tocaste DTO, `pnpm build` y `pnpm test` del backend.
