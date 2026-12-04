# T-0028 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-04 · iteración 1 · Opus/high, plan

**Resultado:** hecho — hotfix v0.4.1 listo para merge en `main` y `dev`; cierre sin commit ni merge (pendiente OK del usuario).

**Cambios**
- `apps/backend/src/ai/lib/http.ts` — `requestAi()` único para los 4 proveedores; `UNAVAILABLE` para 5xx y estados no clasificados; reintento 500/1000/2000 ms ±20%, 4 intentos, presupuesto 30 s, QUOTA una vez con Retry-After ≤2 s; un `warn` final sin contenido.
- `apps/backend/src/ai/ai.types.ts` — `AiProviderConfig` gana `maxAttempts` y `budgetMs`; nuevo `AiErrorKind` `UNAVAILABLE`.
- `apps/backend/src/ai/providers/*.ts` — los 4 proveedores usan `requestAi()`. «Probar» de IA y voz a texto hace 1 intento.
- `apps/backend/src/ai/ai-settings.service.ts`, `assistant/assistant-transcriber.service.ts`, `assistant/lib/stt-errors.ts` — mensajes por servicio (interprete, voz a texto, Probar).
- `apps/backend/src/estimations/estimations.service.ts` — `estimate(…, { aiBudgetMs })`; el asistente pasa 12 s.
- `apps/backend/src/assistant/assistant-appointment.resolver.ts` — `resolveJobs`: trabajo pendiente sin estimación → 60 min, origen `DEFAULT`, aviso único, confirmable; `DEFAULT` se reutiliza al reinterpretar; guardado como `MANUAL`.
- `apps/backend/src/assistant/lib/assistant-limits.ts` — `DEFAULT_JOB_MINUTES = 60`.
- `apps/frontend/src/shared/ui/adaptive-drawer.tsx` — causa: el pie vive en un portal de Radix montado tras el primer render; el ResizeObserver nunca se enganchaba y `footerHeight` quedaba en 0 (suelo 100 px frente a ~218 px). Fix: ref callback con estado y padding = max(pie, 5.5 rem) + teclado + 1 rem. Beneficia a todos los consumidores.
- `apps/frontend/src/shared/ui/toast.tsx`, `toast-context.ts`, `use-toast.ts` — avisos con `@radix-ui/react-toast` (nueva dependencia), montados en `private-layout`.
- `apps/frontend/src/features/assistant/lib/applied-summary.ts` — textos del resumen; APPLIED o PENDING_APPROVAL cierra el panel con aviso; OPEN (FAILED) se queda. Bandeja: aprobar → aviso + cierra detalle. Trabajos muestran «· por defecto».

**Decisiones**
- D-185 a D-189 en `docs/decisions/LOG.md`; D-189 enlaza ADR 0006 (`@radix-ui/react-toast`).

**Verificación**
- Backend `src/ai`, `src/assistant`, `src/estimations`, `src/settings`: 53 suites / 1779 tests ✅ · `pnpm build` ✅.
- Suite completa backend: 21 fallos en 6 suites (customers, vehicles, capacity por fecha, security/tenant-isolation) idénticos en `main` limpio. Previos, ajenos.
- Frontend: `pnpm build` ✅; `pnpm lint` 16 problemas previos (react-hooks/set-state-in-effect), ninguno en ficheros de la tarea.
- Imagen de producción del front con `--frozen-lockfile` ✅. `docker-compose up` local ✅.
- Incidente: subagentes ejecutaron `pnpm lint` (script con `--fix`) y `git stash`. Se revirtieron 131 ficheros ajenos con OK del usuario. `stash@{0}` se conserva por decisión del usuario.

**Pendiente / riesgos**
- Usuario: probar C (panel con pie) en iPhone (Chrome) tras desplegar v0.4.1.
- `formatMinutes` muestra «1h 0min» para 60 (cosmético).
- Deuda: separar `lint` y `lint:fix` del backend (STATUS, debt 5).
