# Frontend · arquitectura y convenciones

React 19 · Vite 7 · TypeScript 5.9 · TanStack Query 5 · React Router 7 · Tailwind 3 + Radix (shadcn) · dnd-kit · FullCalendar · Recharts · Zustand (auth). UI: ver `design-system.md`. Rutas y features: `_generated/frontend-map.md`.

## Estructura

```
src/app/            router.tsx (rutas + guards de rol), providers.tsx, layouts/
src/features/<f>/   api/ (funciones request) · components/ · model/ (tipos, mapas de estado) · pages/ · hooks/ (opcional)
src/shared/         api/ (http-client, query-client, query-keys) · ui/ · hooks/ · lib/ (format, date-time) · config/
src/components/ui/  primitivas shadcn (no lógica de negocio)
```

Reglas: una feature no importa `components/` de otra salvo vía `shared/` (si dos features lo necesitan, súbelo a `shared/`). Ficheros >400 líneas → dividir al tocarlos.

## Datos

- `shared/api/http-client.ts`: `httpRequest<T>(path, {method, body})` añade Bearer (localStorage `gestion_taller_token`), lanza `ApiError(message, status, payload)`. Mostrar errores con `getErrorMessage()`.
- `shared/api/query-client.ts`: retry 1, staleTime 20s, sin refetch al foco.
- **Claves de query: siempre `queryKeys` de `shared/api/query-keys.ts`**, también en `invalidateQueries` (hoy hay 72 literales: deuda).
- Patrón objetivo: `features/<f>/hooks/use-<entidad>.ts` con `useQuery`/`useMutation`; componentes no llaman `useQuery` en línea (hoy sí en 60 ficheros: migrar al tocar).
- Mutaciones: `onSuccess` → `invalidateQueries` del prefijo de la entidad. Optimista solo en drag & drop (workflow).
- Borrador editable (asistente): `features/assistant/hooks/use-draft-editor.ts` envía solo lo cambiado, con la `revision` actual, al salir del campo o con Enter; recuperación en 409/404. Lo usan el panel y la bandeja. Un 400 de un control concreto (p. ej. «Otra hora» fuera de horario) se pinta junto al control con el tercer argumento de `onPatch` (`onInlineError`); el resto va al error general.
- Revisión del asistente (T-0027b): `components/draft-review.tsx` es el bloque único del panel y de la bandeja: frase con `EntityBadge` inline (`transcript-badges.tsx`) → lista de datos (`entity-list.tsx`, acordeón bajo su fila) → tarjetas por acción (avisos, errores, candidatas). Cada control del dato es `entity-editors/*`, que reutiliza los controles y `patch` existentes. Lógica pura (`entities` → segmentos, grupos, dudas, fallback) en `features/assistant/lib/` con Vitest; sin tests de componentes (jsdom por fichero desde T-0050, D-325). Las tarjetas conservan avisos, errores y candidatas, sin «Editar datos» (T-0025, D-161, sustituido por D-221). La hora del taller sale de `capacityResources.timeZone` (`lib/appointment-edits.ts`, `zonedToUtcIso`), no de la del navegador.
- Auth: `features/auth/model/auth-store.tsx` (contexto de React), valida con `GET /me`. Guards de rutas en `app/route-guards.tsx` (`RequireAuth`, `PublicOnly`, `RequireRole`).
- **401 = sesión caducada** (T-0056, D-361): `httpRequest`/`httpBlobRequest` recuerdan el token que enviaron. Un 401 con token llama a `expireSession(token)` (`shared/api/session-expiry.ts`), que solo actúa si ese token sigue guardado: así varios 401 a la vez dan un solo aviso y un 401 tardío no cierra una sesión nueva. Borra el token, marca el aviso y avisa al `AuthProvider`, que deja la app sin sesión (`queryClient.clear()`, cierra los avisos en pantalla, pero **no** da de baja el push: D-366). `RequireAuth` guarda la ruta (`rememberAfterLogin`, solo la lista de `safeInternalPath`) y lleva a `/login`, que enseña el banner «Tu sesión ha caducado. Vuelve a entrar.». Lo mismo al arrancar y en `visibilitychange` si el `exp` ya pasó (`shared/lib/jwt.ts`), salvo en `/tv/`. Las peticiones `auth: false` (login, TV, manifiesto) no envían token y tratan su 401 ellas mismas. `getErrorMessage` nunca devuelve «Unauthorized».

## Formularios (ADR 0009, T-0058)

react-hook-form + zod (`@hookform/resolvers`). **Todos los formularios** siguen este patrón (pilotos en T-0058, lotes en T-0059, T-0060 y T-0061; inventario y excepciones en el README de E-07). Única excepción: la revisión de importación ICS (`import-review-dialog.tsx`, D-385), que es una selección por casillas sin envío con validación. Un formulario nuevo nace ya con este patrón. No introducir otra librería sin ADR.

- **Esquema** en `features/<f>/model/<x>-schema.ts`. Los límites son constantes de la feature (`features/customers/model/limits.ts`), iguales al `@MaxLength` del DTO. Si el DTO no tiene límite, se le añade en la misma tarea.
- **Formulario**: `useForm({ resolver: zodResolver(schema), mode: 'onTouched', shouldFocusError: false })`. `<Form {...form}>` envuelve un `<form noValidate onSubmit={formSubmitHandler(form, onValid)}>` (`shared/forms/submit.ts`): valida y, si falla, `focusFirstError` lleva al primer `[aria-invalid="true"]`/`[data-invalid]` en el orden del DOM y lo centra (D-374). Si no hay ninguno que enfocar (valores puestos con `setValue`), lo avisa en el banner del modal; `{ fieldLabels }`, el tercer argumento, nombra esos campos (D-439). Los valores que llegan de un picker se ponen con `setValue(…, { shouldDirty: true })`, y su error se pinta junto al picker con `invalid`.
- **Campos**: `components/ui/form.tsx` (patrón shadcn: `FormField`, `FormItem`, `FormLabel`, `FormControl`, `FormDescription`, `FormMessage`, `FormCharCount`). Para texto, `TextFormField` (`name`, `label`, `max`, `multiline`…) pone `maxLength`, el contador «N/máx.» y el error. `Input`, `Textarea`, `Select` y `Switch` se pintan en rojo con `aria-invalid`. Los controles propios (pickers, `DurationInput`) reciben `invalid`.
- **Errores del servidor**: el `onSubmit` de las props devuelve una promesa. En el `catch`, `applyServerErrors(form, error, fieldMap?)` (`shared/forms/server-errors.ts`) pone cada `errors[].field` en su campo y devuelve el texto del banner con lo que no tiene campo. El banner va a `errorMessage` del `ResponsiveModal`/`FormModal`, arriba del cuerpo con `role="alert"`. Los editores de arrays compartidos (`PlannedServicesEditor`, `VisitsEditor`) siguen controlados y reciben sus errores por prop. Ejemplo de `fieldMap` con índices reordenados: `mapAppointmentServerPath`.
- **Ediciones inline** (guardan campo a campo: `work-order-info-panel`, `work-order-title-editor`, `service-note`): un `useForm` por bloque. Al salir del campo se valida con `trigger(campo)` y, si pasa, se guarda solo ese campo. Si el servidor rechaza el cambio, `applyServerErrors` lo devuelve a su campo y lo que no tiene campo sale en el aviso de siempre. Siguen siendo inline: no se convierten en modales.
- **Páginas completas con «Guardar»** (ajustes del taller): `form.reset(datos, { keepDirtyValues: true })` al llegar la consulta (una recarga no pisa lo escrito) y `useUnsavedChangesGuard(isDirty)` (`features/settings/hooks/`) para el aviso «¿Descartar cambios?» al navegar o cerrar la pestaña.
- **Horario semanal** (`WeeklyScheduleEditor`, controlado): el esquema llama a `addWeeklyScheduleIssues` (`planning/model/weekly-schedule-schema.ts`), que pone cada error en `weeklySchedule.<día>.<tramo>.<start|end>`; el editor recibe `errors={weeklyScheduleEditorErrors(...)}` y `onDayBlur` hace `trigger(scheduleDayFieldPaths(...))`.
- **Secretos** (claves de IA y del asistente, contraseñas): nunca en `defaultValues` desde la consulta ni en la caché; se vacían tras guardar o fallar.
- **Sin `<form>`** (visitas, firma): `<Form {...form}>` igual, y el botón llama a `form.handleSubmit(onValid, onInvalid)`. Un diálogo con `useDirtyGuard` tiene el `useForm` en el mismo componente que la guarda, para que «sucio» sea `form.formState.isDirty`.
- **Filas editables que guardan solas** (plantillas de servicio e inspección, D-383): `useInlineRowForm` (`shared/forms/use-inline-row-form.ts`) da un `useForm` por fila; guarda al salir solo si cambió y es válido. El contenedor sabe si hay filas sin guardar con `use-dirty-rows.ts`.
- **Pickers de entidad** dentro de un campo: `FormEntityPicker` (`shared/ui/form-entity-picker.tsx`) les pasa `invalid` y `aria-describedby`. **Números como texto**: `intString` (`shared/forms/number-fields.ts`) y `decimalString` (`shared/forms/decimal-fields.ts`, la misma regex que los DTO).
- **Mensajes**: en español y sin el nombre del campo, con el mismo tono en zod (`shared/forms/zod-es.ts`, D-375) y en el backend (`createValidationPipe`). Fuera de un formulario (listados, `ErrorState`, acciones sueltas) el error se enseña siempre con `getErrorMessage`, nunca con `error.message` en crudo: da el primer `errors[].message`, más «(y N más)» (D-377, D-388).

## Borradores de formularios (T-0080, D-441 a D-445)

- **Hook** `useFormDraft({ form, formName, scopeId?, enabled, schemaVersion, fields?, signatureField?, meta? })` (`shared/forms/use-form-draft.ts`) → `{ restore, flush, clear, restoredAt, signatureDropped }`. Guarda con debounce de 500 ms, en `visibilitychange→hidden`, `pagehide`, al desmontar y al cambiar de clave. No escribe si el formulario está limpio, tras `clear()` (hasta el siguiente cambio) ni con las escrituras bloqueadas.
- **Almacén** `shared/forms/form-draft-storage.ts`: clave `gt-draft:v1:<tenantId>:<userId>:<form>[:<scopeId>]`. Al leer comprueba versión, esquema, usuario, taller y caducidad de 24 h; el JSON corrupto se borra. Quita los campos de tipo token. Con cuota llena purga caducados; si la firma no cabe se guarda sin ella (`signatureDropped`).
- **Cuándo se borra**: al crear, al descartar con confirmación (X, «Cancelar» o Escape), al cerrar sesión (del usuario) y al entrar (caducados y de otros talleres). Salir con cambios (gesto atrás, push, cambio de ruta) lo guarda (D-441). La sesión caducada no borra.
- **Registro** `shared/forms/open-forms.ts` (`hasOpenDirtyForms`, `allHaveDrafts`, `flushAllDrafts`). Lo alimenta `ResponsiveModal`; «Actualizar» (`shared/ui/app-update-notice.tsx`) y `shared/pwa/use-sw-navigate.ts` hacen flush antes de recargar o navegar.
- **Modal**: la prop `draft` de `ResponsiveModal` pinta `DraftRestoredNotice` («Empezar de cero») y activa la pregunta «¿Salir?».
- **Tests**: `test/setup.ts` borra los `gt-draft:*` tras cada test.

## Roles en UI

Guards en `router.tsx` (`RequireAuth`, `RequireRole allowed={isOperativeRole|canAccessWorkflow|…}`). La UI oculta; **el backend es quien autoriza**. Nunca confiar en un guard de frontend para seguridad.

## Shell móvil y teclado (D-316)

- El documento no hace scroll: el shell privado pone la clase `app-shell-locked` en `<html>` (`useLockDocumentScroll`) y su raíz es `fixed inset-0`. El layout público y la TV conservan el scroll del documento.
- `<main>` es el único scroller. Nada de `h-full` que haga desbordar una `section` en móvil: usa `xl:h-full` o `PageContainer variant="viewport"` si el scroll es interno.
- Teclado abierto en el shell: `useLockDocumentScroll` pone `--keyboard-inset` y `data-keyboard-open` en `<html>`; la raíz acaba en el borde del teclado (`bottom: var(--keyboard-inset)`), la barra inferior se oculta y el campo enfocado se trae a la vista dentro de `<main>`. No devolver el documento a 0 sin traer el campo: queda bajo el teclado.
- Los drawers con formularios usan `useKeyboardInset` (`shared/hooks`), `repositionInputs={false}` y `noBodyStyles`; `ResponsiveModal` y `AdaptiveDrawer` ya lo hacen. El alto de referencia se mide con un elemento `fixed` (`readLayoutHeight`), no con `innerHeight`, que en iOS no coincide.
- Los drawers no se cierran deslizando ni pulsando fuera (`dismissible={false}`): se cierran con la X, sus botones o Escape, y con cambios sin guardar piden confirmación (`useDirtyGuard`). Ver «Cierre de modales» en `design-system.md`.
- En Safari (no instalada) puede quedar un hueco del alto de la pastilla de la URL sobre el teclado: es interfaz del navegador. La referencia es la PWA.
- En «Crear nuevo» (`EntityPicker`), quita el foco del buscador antes de abrir otro drawer.

## TV (`features/tv`, `/tv/:token`)

Pública por token, lazy, polling 20s, wake lock, CSS propio (`tv.css`). Horizontal 16:9, rejilla uniforme por tramos de pulgadas, solo trabajo pendiente. Cambios en TV: respetar esas decisiones.

## Comandos

`pnpm dev` (5173) · `pnpm build` (tsc + vite, **es el type-check**) · `pnpm lint` · `pnpm test` (Vitest + Testing Library; jsdom por fichero con `// @vitest-environment jsdom`, D-325).
