---
id: T-0061
titulo: Formularios lote 3 — ajustes, usuarios, integraciones y resto (cierre de la migración)
fase: F4-lanzamiento
tipo: refactor
feature: F-CFG
prioridad: P2
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0061-formularios-lote-3
depende_de: [T-0058, T-0059, T-0060]
---

# T-0061 · Formularios lote 3 — ajustes, usuarios, integraciones y resto

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0061`.
¿Por qué esta configuración? Cierra la migración de los 51 formularios y toca usuarios y contraseñas, claves de IA y de iCloud y ajustes que afectan a todo el taller; Opus orquesta (como en T-0059 y T-0060, una sola tarea por D-378) y `security` revisa al final. Si el contexto se llena, el `log.md` es la memoria: migrar por grupos y anotar cada fichero hecho.

## Objetivo

Migrar los formularios que quedan al patrón de T-0058 (react-hook-form + zod): error en su campo y en español, validación al salir del campo, foco y scroll al primer error, contador «N/máx.» alineado con el `@MaxLength` del DTO y errores del servidor en su campo. Al cerrar **no queda ningún `<form>` ni ningún diálogo de edición fuera del patrón** (salvo las excepciones decididas abajo) y la deuda de lint de `settings-empresa-page` (`set-state-in-effect`) desaparece al sustituir los `useEffect` por `form.reset`.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0009-formularios-rhf-zod.md` — receta «Migrar un formulario».
- Logs de los lotes anteriores, **imprescindibles**: `T-0059-formularios-lote-1/log.md` (D-380, D-381 y los 4 bugs: `fieldMap` que devolvía `path` para campos desconocidos y perdía el error; `revalidate*` leyendo `formState.touchedFields` en vez de `getFieldState`; selector fuera de `FormField` cuyo error no se veía; botones sin `type="button"` que enviaban el form) y `T-0060-formularios-lote-2/log.md` (D-382 a D-384 y los helpers).
- Helpers que **se reutilizan**: `apps/frontend/src/shared/forms/{decimal-fields,number-fields,dirty-fields,use-dirty-rows,use-inline-row-form,server-errors,focus-first-error}.ts`, `shared/ui/{number-form-field,form-entity-picker}.tsx` y `components/ui/form.tsx` (`TextFormField`, `FormCharCount`).
- Modelos a copiar: `features/vehicles/components/create-vehicle-form.tsx` (+ `model/vehicle-form-schema.ts`) y `features/suppliers/components/create-supplier-form.tsx`.
- Backend: `apps/backend/src/common/pipes/lote-2-limits.spec.ts` (patrón de test de límites) y `validation.pipe.ts`.
- Puntos concretos del lote:
  - `apps/frontend/src/features/settings/pages/settings-empresa-page.tsx:58-75` — 10+ `useState` rellenados en un `useEffect` (el error de lint previo).
  - `apps/backend/src/settings/dto/update-tenant-settings.dto.ts:21,25` (mensajes en inglés técnico «workdayStartTime must be in HH:MM format») y `:111-156` (datos de empresa y `invoiceFooterText` **sin `@MaxLength`**; solo `timeZone` 64).
  - `apps/backend/src/users/dto/create-tenant-user.dto.ts:28` — `password` solo `@MinLength(8)`, sin máximo (el login limita a 128).
  - `apps/backend/src/calendar-integrations/dto/connect-icloud.dto.ts:4-9` — usuario y contraseña de app sin máximos.
  - `apps/backend/src/display-screens/display-screens.controller.ts` — el DTO de pantallas TV vive dentro del controller (nombre 80).
  - `apps/frontend/src/features/users/components/tenant-users-manager.tsx` (733 l.) y `calendarIntegrations/components/import-review-dialog.tsx` (556 l., reformado en T-0063 con casillas de selección).

## Alcance (rutas relativas a `apps/frontend/src/features/`)

| Fichero | DTO · límites | Notas |
|---|---|---|
| `settings/pages/settings-empresa-page.tsx` | `UpdateTenantSettingsDto` · **añadir** nombre 200, CIF 20, dirección 300, ciudad y provincia 100, CP 20, teléfono 50, email 254, pie de factura 2000 | `form.reset(settings)`; IVA y tarifa con `decimalString`/`NumberFormField` |
| `settings/pages/settings-agenda-page.tsx` | mismo DTO · `@Min`/`@Max` ya existen | Horas `HH:MM` con mensaje en español en el DTO; inicio < fin |
| `settings/pages/settings-apariencia-page.tsx` | mismo DTO · colores `#RRGGBB` | Error de color bajo el campo |
| `settings/pages/settings-cleanup-page.tsx` | `PurgeDataDto` · confirmación 20 | La palabra de confirmación se valida en cliente y servidor |
| `settings/components/company-logo-card.tsx` | `UpdateBrandingDto` · nombre corto 12, con `message` propio en español | |
| `users/components/tenant-users-manager.tsx` | `Create/UpdateTenantUserDto` · nombre 120 (ya), email válido y ≤ 254, **contraseña 8–128 (añadir `@MaxLength(128)`)**, productividad 10–100, color `#RRGGBB` | **Dividir** (733 l., límite 600): lista, formulario de alta/edición y horario semanal |
| `assistant/components/assistant-settings-manager.tsx` | `UpdateAssistantSettingsDto` · modelo 120, clave 500 | La clave nunca se rellena con el valor guardado |
| `estimations/components/ai-settings-manager.tsx` | DTO de `estimations.dto.ts` · modelo 120, URL base 300, clave 400 | Ídem; URL válida |
| `calendarIntegrations/components/calendar-migration-panel.tsx` | `ConnectIcloudDto` · **añadir** usuario 254 (email), contraseña de app 8–100 | Contraseña no se guarda ni se loguea |
| `tv/components/display-screens-manager.tsx` | DTO en `display-screens.controller.ts` · nombre 80 | Sacar el DTO a su fichero `dto/` |
| `planning/components/bays-manager.tsx` | `capacity.dto.ts` · nombre 60 (el front ya lo pone) | `TextFormField` |
| `maintenance/components/force-delete-work-order-dialog.tsx` | `ForceDeleteWorkOrderDto` (booleano) | La palabra de confirmación solo se valida en cliente: se queda así, con error en su campo |
| `workflow/components/workflow-columns-dialog.tsx` *(sin `<form>`)* | `UpdateWorkOrderColumnDto` · nombre 80 | Filas con `use-inline-row-form` (D-383) |
| `workflow/components/card-customize-dialog.tsx` *(sin `<form>`)* | `UpdateWorkOrderCardPrefsDto` · 80 por elemento | Solo casillas: ver decisiones abiertas |
| `calendarIntegrations/components/import-review-dialog.tsx` *(selección)* | `calendar-import.dto.ts` · título 200, notas 4000 | Ver decisiones abiertas |

## Requisitos / criterios de aceptación

- [ ] Los ficheros del alcance (menos las excepciones decididas) usan `Form`/`FormField`/`TextFormField` y un esquema zod (`model/<x>-form-schema.ts`, constantes `<FEATURE>_LIMITS` en `model/limits.ts`). Ningún `hasAttemptedSubmit` ni `useState` de campo; `form.reset(...)` sustituye a los `useEffect` que rellenaban el estado.
- [ ] **Backend**: `@MaxLength` donde falte en los DTO del lote (datos de empresa, pie de factura, iCloud, contraseña de usuario a 128, DTO de pantallas TV sacado a `dto/` con sus límites), mismos números que el front. Columnas `text`: sin migración (comprobar en `schema.prisma`). Los mensajes en inglés técnico de `update-tenant-settings.dto.ts:21,25` pasan a español sin nombre de propiedad («Formato HH:MM»), para que el pipe los use bajo el campo. Los números elegidos van al log como D-NNN.
- [ ] Spec backend `lote-3-limits.spec.ts`, al estilo de `lote-2-limits.spec.ts`: 201 (o máx.+1) falla y máx. pasa, por DTO; contraseña de usuario de 129 falla.
- [ ] Ajustes del taller (empresa, agenda, apariencia): un `useForm` por página con `form.reset` al cargar los ajustes; guardar con el botón actual; «Descartar cambios» si hay `isDirty` al salir (D-381). El error de lint `react-hooks/set-state-in-effect` de `settings-empresa-page.tsx` desaparece.
- [ ] Usuarios: alta y edición con esquema único; contraseña 8–128; email duplicado (409/400 del servidor) en el campo de email; el rol y los permisos no cambian; el horario semanal valida `inicio < fin` por tramo con el error en su fila.
- [ ] Claves e integraciones (IA, asistente, iCloud): los campos secretos nunca se rellenan con el valor guardado, no se escriben en la caché de la consulta ni en el log, y su error del servidor no los repite.
- [ ] Los editores inline (columnas, elevadores, estanterías TV) guardan al salir solo si cambió y es válido (D-383), con `trigger` por ruta de campo y no `trigger('fila.N')` (bug de RHF 7.93).
- [ ] `fieldMap` devuelve `undefined` para campos que no existen en el formulario (error al banner), y los botones que no envían llevan `type="button"`.
- [ ] Contador y `maxLength` en todo texto con `@MaxLength` del DTO; no deja escribir de más.
- [ ] Los ficheros de más de 600 líneas que se tocan (`tenant-users-manager.tsx`) acaban por debajo, partidos por responsabilidad y sin cambio de comportamiento.
- [ ] **Barrido de cierre de la migración**: ningún `hasAttemptedSubmit`; ningún `error.message` en crudo; ningún `<form` de `src/features` fuera de `Form` salvo las excepciones listadas en el log (con su motivo). Anotar el resultado en el README de E-07 (los tres lotes y la lista de excepciones).
- [ ] Seguridad (`security`): contraseñas y claves no se loguean ni se devuelven; los `@MaxLength` no cambian la verificación de roles ni de tenant; `RolesGuard` y `@Roles()` siguen donde estaban (regla 2); el cambio de DTO de pantallas TV no abre el endpoint.
- [ ] Tests (jsdom, D-325): por formulario con lógica propia, error al salir de un campo, foco en el primer error al enviar, contador en el límite y un `400` con `errors[]` que acaba en su campo; regresión de campos por ruta en usuarios (tramos del horario) y en las filas inline; ajustes de empresa con `form.reset`.
- [ ] Docs: marcar el lote 3 como hecho y cerrar el inventario en el README de E-07; `docs/architecture/frontend.md` (el patrón ya cubre todos los formularios: quitar la nota de «conviven los dos patrones»); `node scripts/docs/generate.mjs` si cambian DTO o el mapa del front.
- [ ] Changelog (Mejorado): «Ajustes del taller, usuarios, integraciones, pantallas TV y elevadores marcan el error en el campo, enseñan los caracteres que quedan y te llevan al primer error al guardar. Todos los formularios de la app siguen ya el mismo comportamiento.» Interno: «Contraseña de usuario limitada a 128 caracteres, igual que el login».

## Fuera de alcance

- Pipe global y `forbidNonWhitelisted` (T-0047); revalidación del JWT (T-0046); sesión larga y «Recordarme» (T-0064, que añadirá su casilla al login ya migrado).
- Cambiar qué ajustes existen, los roles o las reglas de negocio de usuarios.
- Rediseñar la UX de los diálogos; solo cambia cómo se valida y se muestra el error.
- El error de lint de `signature-pad` (no es de formularios).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- `import-review-dialog.tsx`: es una selección por casillas de hasta 3000 filas (T-0063). Propuesta por defecto: **no pasa a RHF** (un `useForm` por fila sería costoso y no hay un envío con validación), pero sus campos de texto (matrícula por fila) reciben `maxLength` y los errores del servidor usan `getErrorMessage`; queda como excepción documentada en el log.
- `card-customize-dialog.tsx`: solo casillas, sin texto que validar. Propuesta por defecto: se migra con esquema mínimo y banner, como en D-379, para que no quede ningún diálogo fuera del patrón.
- Límites de partida de empresa y de la contraseña de iCloud, a confirmar con datos reales si se puede.

## Plan sugerido por agente

1. **backend**: `@MaxLength` en datos de empresa, pie de factura, iCloud y contraseña de usuario; mensajes en español de las horas; DTO de pantallas TV a `dto/`; `lote-3-limits.spec.ts`; `pnpm build` y tests de los módulos.
2. **frontend**, por grupos y anotando cada fichero en el `log.md`:
   1. ajustes del taller: empresa, agenda, apariencia, limpieza y marca;
   2. usuarios (dividido en lista, formulario y horario);
   3. integraciones y claves: asistente, IA, iCloud y la revisión de importación (excepción);
   4. editores pequeños: pantallas TV, elevadores, columnas, tarjeta, borrado forzado.
3. **qa**: tests por grupo, regresión de rutas por campo y el barrido de cierre.
4. **security**: revisión del diff (usuarios, claves, DTO de pantallas TV).

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test -- settings users assistant estimations calendar-integrations display-screens capacity maintenance common/pipes
npx eslint src/settings/dto src/users/dto src/calendar-integrations/dto src/display-screens src/maintenance/dto   # sin --fix
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Barrido de cierre
grep -rn "hasAttemptedSubmit" apps/frontend/src/features/ || echo "sin hasAttemptedSubmit"
grep -rln "<form" apps/frontend/src/features/ | xargs grep -L "components/ui/form\|<Form " || echo "ningún <form> fuera del patrón"
# Docker local: empresa con nombre de 201; usuario con contraseña de 129; hora de fin anterior a la de inicio; iCloud con usuario no email; nombre de pantalla TV vacío; columna con nombre de 81
```
