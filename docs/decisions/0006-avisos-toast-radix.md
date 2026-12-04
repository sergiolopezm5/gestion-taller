# 0006 · Avisos no invasivos con `@radix-ui/react-toast`

**Fecha:** 2026-12-04 · **Estado:** aceptada (T-0028; D-189)

## Contexto
- Al confirmar una acción del asistente el panel mostraba «Orden aplicada» en línea: no quedaba claro qué se había creado.
- D-005 fija un sistema de toasts para confirmaciones y errores; no existía.
- Hotfix sobre `main` (v0.4.1): hacía falta una solución probada, accesible y sin componente propio nuevo.
- El front ya usa Radix (Dialog, Popover…), así que una primitiva más mantiene el criterio.

## Decisión
- Nueva dependencia `@radix-ui/react-toast` en `apps/frontend`.
- Envoltorio único en `shared/ui/toast.tsx` (`ToastProvider`, montado en `private-layout`), contexto en `toast-context.ts` y hook `useToast()` en `use-toast.ts`.
- Reglas: 4 s, `aria-live` polite, cerrable, solo tokens semánticos. Los errores y las decisiones siguen en `useAppAlert` o en línea.

## Consecuencias
- (+) Avisos accesibles y coherentes con el resto de primitivas Radix; un solo punto de uso.
- (+) Sin componente propio de temporización ni foco.
- (−) Una dependencia más en el lockfile del front (`pnpm-lock.yaml`) que hay que mantener.
- (−) Si Radix cambia la API del toast, el envoltorio absorbe el cambio.

## Alternativas descartadas
- Componente propio con `setTimeout` — más código a mantener y sin gestión de foco ni `aria-live` probada.
- Solo texto en línea dentro del panel — no se ve al cerrar el panel, que es justo el caso de T-0028.
