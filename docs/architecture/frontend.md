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

## Formularios

Hoy: `useState` por campo + `required` HTML + checks ad hoc; error vía `FormModal errorMessage`. Objetivo (ADR pendiente): `FormField` común y, después, react-hook-form + zod. No introducir otra librería sin ADR.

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

`pnpm dev` (5173) · `pnpm build` (tsc + vite, **es el type-check**) · `pnpm lint`. Tests: no hay. Vitest aplazado a F2 (D-132): no se pudo instalar en T-0019a (almacén de pnpm de root); la lógica pura de `features/assistant/lib/` queda lista para probarla.
