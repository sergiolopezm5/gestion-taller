# T-0073 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-14 · iteración 1 · Opus/medio (modo plan) + agentes frontend y qa

**Resultado:** hecho — tarjeta «Fluidos y capacidades» en la OT (sección Vehículo) y en la ficha del vehículo; interruptor en Integraciones. Pendiente: commit y merge del usuario.

**Cambios**
- `apps/frontend/src/features/vehicleFluids/` (nuevo) — types (con URLs de buscadores oficiales), `lib/plate`, `lib/group-components`, `api` (7 llamadas con `httpRequest`), hooks `useVehicleFluids`, `useFluidsFlow` (reducer puro) y `useIadaOptions`; componentes `VehicleFluidsCard`, `FluidsSection`, `FluidsResult`, diálogos de variante e IADA sobre ResponsiveModal, enlaces a fuentes; tests y fixtures.
- `workOrders/components/work-order-info-panel.tsx` — «Fluidos y capacidades» plegado en la sección Vehículo (matrícula de la ficha o temporal).
- `vehicles/pages/vehicle-detail-page.tsx` — Panel tras «Datos del vehículo»; colores de paleta pasados a tokens.
- `settings/pages/settings-integraciones-page.tsx`, `settings/model/types.ts`, `settings/api/settings-api.ts` (payload parcial) — fila «Consulta de fluidos por matrícula»; insignia amber → `StatusBadge`; Toggle nativo → `components/ui/switch`.
- `components/ui/switch.tsx` — acepta `aria-label`.
- `auth/lib/permissions.ts` — `canConsultFluids`. `shared/api/query-keys.ts` — `vehicleFluidsAll`, `vehicleFluids`, `fluidsIadaAll/Makes/Models/Types`.
- `apps/backend/prisma/seed.ts` — «Taller Demo» de desarrollo con `fluidsLookupAllowed: true`.

**Decisiones**
- D-430 — la tarjeta usa `enabled` de `GET /vehicle-fluids`, no `/settings`; sin perfil y apagada no se pinta; con perfil, sin botones — `/settings` es solo ADMIN.
- D-431 — en la OT, tarjeta plegada dentro de «Vehículo» (elegido por el usuario) — no duplicar datos (D-335) ni ocupar el panel.
- D-432 — URLs de los buscadores oficiales como constantes del front — páginas públicas de terceros, iguales en SaaS y dedicado.
- D-433 — ante 400 `*_NOT_VERIFIED` se repite el `lookup` una vez por acción; si vuelve a fallar, aviso «pulsa de nuevo». Listas IADA en front: 10 min y se tiran ante `FLUIDS_IADA_NOT_VERIFIED`.
- D-434 — el seed crea el taller de desarrollo con fluidos permitidos — probar en local; el seed no corre al desplegar.

**Corrección del contrato del prompt**
- `GET /vehicle-fluids` devuelve `{enabled, profiles}`, no un array. `GET /settings` es solo ADMIN.

**Bug de revisión (corregido con test)**
- Las listas de IADA se cacheaban 6 h en el front, pero el backend solo acepta ids servidos en 15 min (D-423). Ahora 10 min y se eliminan ante `FLUIDS_IADA_NOT_VERIFIED`.

**Verificación**
- Frontend: `pnpm lint` ✅ · `pnpm test` ✅ 145 ficheros / 1248 tests (76 nuevos) + server.test ✅ · `pnpm build` ✅ · `docs --check` ✅.
- qa: LISTO. Docker local con URLs `FLUIDS_*` y tenant Taller Demo con `pnpm tenant:features --fluids-lookup on`. Usuario probó y aprobó.

**Pendiente / riesgos**
- T-0074 (seguridad de la épica), siguiente.
- TotalEnergies `equipment` sigue bloqueado por WAF (SEC-55).
- Sin tests de la ficha de vehículo como página, del Drawer móvil ni del temporizador del 429.
- Candidatos de IADA solo muestran la etiqueta.
- Para no ADMIN no se distingue «plan no lo permite» de «apagado por el taller».
- Commit y merge de `feat/T-0073-fluidos-tarjeta-ot-vehiculo`: a cargo del usuario.
