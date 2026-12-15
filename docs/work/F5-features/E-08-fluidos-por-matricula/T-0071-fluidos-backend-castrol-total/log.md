# T-0071 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-14 · iteración 1 · Opus/high (modo plan)

**Resultado:** hecho — backend de fluidos con Castrol (principal) y TotalEnergies (respaldo). Pendiente: commit y merge del usuario. IADA en T-0072.

**Cambios**
- `apps/backend/src/vehicle-fluids/` — `CastrolFluidsProvider` (country settings cacheados 1 h; captcha o plate search desactivado → no disponible; `usaLicensePlateSearch` → recommendations) y `TotalEnergiesFluidsProvider` (token anónimo hasta exp−60 s, un reintento ante 401; `vrm` → `equipment`). Normalización a `FluidComponent`, textos sin HTML y con topes.
- Endpoints (JwtAuthGuard, TenantGuard, RolesGuard): `GET /vehicle-fluids?plate=` (ADMIN, RECEPTIONIST, ADMINISTRATION, MECHANIC); `POST /vehicle-fluids/lookup` y `/select` (ADMIN, RECEPTIONIST, MECHANIC).
- `apps/backend/prisma/schema.prisma` — enum `FluidSource`, modelo `VehicleFluidProfile` (`@@unique tenantId+plate+source`), `TenantSettings.fluidsLookupAllowed` (false) y `fluidsLookupEnabled` (true). Migración aditiva `20261214142512_t0071_vehicle_fluids`.
- Interruptores: `pnpm tenant:features --fluids-lookup on|off`; `fluidsLookupEnabled` en PUT `/settings`; feature `fluidsLookup` en el contrato v1 (`apps/platform-api` enums y schemas, ejemplos regenerados, `apps/platform-web` catálogo y etiqueta).
- `apps/backend/src/common/http/fetch-with-timeout.ts` — generalizado (`OutboundHttpError` TIMEOUT|NETWORK, `redirect:'error'`); `ai/lib/http.ts` lo envuelve sin cambiar comportamiento.
- `docker-compose*.yml`, `.env.prod.example`, `.env.instance.example` — `FLUIDS_CASTROL_BASE_URL`, `FLUIDS_TOTAL_BASE_URL`, `FLUIDS_TOTAL_SITE_URL`, `FLUIDS_TOTAL_CONFIGURATION`, `FLUIDS_USER_AGENT` (vacías = desactivado).
- Fixtures de `muestras/` copiadas a `src/vehicle-fluids/testing/fixtures/`.
- Docs: `product/features.md` (F-FLUIDS), `architecture/security.md` (SEC-55), `architecture/deployment-models.md`, `architecture/platform*.md`, `_generated/`.

**Decisiones**
- D-417 — `lookup`/`select` responden 200 con `status`; límite 429 y variante no verificada 400 con códigos estables — el front necesita un código por estado sin tratar la degradación como error.
- D-418 — `select` solo acepta `sourceVehicleId` salido de un `lookup` del mismo tenant, fuente y matrícula (15 min, caché en memoria) — no confiar en ids ni etiquetas del cliente.
- D-419 — 30 operaciones por taller y hora, 2 llamadas salientes a la vez, en memoria; interruptores antes del límite y de la red — evitar captcha/WAF y que apagado = cero red.
- D-420 — `fetchWithTimeout` pasa a `common/http` y lo usan IA y fluidos — un solo cliente saliente con la protección SSRF de SEC-34.
- D-421 — `capacityL` = límite superior y solo con un único volumen; `capacityText` es la referencia; perfil sin componentes útiles no se guarda — números útiles sin perder rangos y condiciones.

**Verificación**
- Backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 181 suites / 4241 tests (105 nuevos: aislamiento entre tenants con Prisma falso, interruptores sin fetch, límite, variante no verificada, limitador, controlador con roles y DTO, HTTP con supertest).
- `platform-api` build ✅ + 207 tests · `platform-web` build ✅ + 113 tests · `docs --check` ✅.
- qa: LISTO. Stack Docker local con las variables: migración aplicada y rutas mapeadas.
- Red real (2026-12-14): Castrol OK de punta a punta (5502NCV → 1 variante, motor 6,1 L DMGA; 1234BCD → 4 variantes, motor 3,8 L, refrigerante 6,5 L). TotalEnergies: `vrm` OK con ambas matrículas, `equipment` 403 (WAF) → UNAVAILABLE.

**Pendiente / riesgos**
- TotalEnergies `equipment` bloqueado por WAF desde servidor (SEC-55). Hoy el respaldo muestra variantes pero `select` da UNAVAILABLE. A revisar en T-0074.
- Limitador y caché en memoria: se reinician con el proceso y no se comparten entre réplicas.
- Sin test contra Postgres real del `(tenantId, plate, source)` único.
- Observaciones de qa (no defectos): un `select` con id no verificado consume cupo; con interruptores apagados, una matrícula inválida devuelve DISABLED en vez de 400; `source: null` se trata como «sin forzar».
- Siguiente: T-0072 (IADA y cruce con Castrol), en conversación nueva.
