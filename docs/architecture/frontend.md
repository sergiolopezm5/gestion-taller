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
- Tarjetas del asistente (T-0025): resumen de una línea por dato y controles tras «Editar datos» (`components/edit-details.tsx`), abiertos solo si hay duda o falta algo. La hora del taller sale de `capacityResources.timeZone` (`lib/appointment-edits.ts`, `zonedToUtcIso`), no de la del navegador.
- Auth: `features/auth/model/auth-store.tsx` (Zustand), valida con `GET /me`. **No hay manejo global de 401** (deuda: limpiar token y redirigir a /login).

## Formularios

Hoy: `useState` por campo + `required` HTML + checks ad hoc; error vía `FormModal errorMessage`. Objetivo (ADR pendiente): `FormField` común y, después, react-hook-form + zod. No introducir otra librería sin ADR.

## Roles en UI

Guards en `router.tsx` (`RequireAuth`, `RequireRole allowed={isOperativeRole|canAccessWorkflow|…}`). La UI oculta; **el backend es quien autoriza**. Nunca confiar en un guard de frontend para seguridad.

## TV (`features/tv`, `/tv/:token`)

Pública por token, lazy, polling 20s, wake lock, CSS propio (`tv.css`). Horizontal 16:9, rejilla uniforme por tramos de pulgadas, solo trabajo pendiente. Cambios en TV: respetar esas decisiones.

## Comandos

`pnpm dev` (5173) · `pnpm build` (tsc + vite, **es el type-check**) · `pnpm lint`. Tests: no hay. Vitest aplazado a F2 (D-132): no se pudo instalar en T-0019a (almacén de pnpm de root); la lógica pura de `features/assistant/lib/` queda lista para probarla.
