# T-0090 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-16 · iteración 1 · opus/high (orquestado: backend, frontend, qa, security, docs-keeper)

**Resultado:** hecho — Eni como fuente de datos (capacidades, productos con imagen del bote, notas de temperatura e intervalos). Usa el vehículo de un perfil guardado (ENI > CASTROL > MOTUL) o, si no hay, busca la matrícula en Castrol; a Eni/Olyslager solo llega el id del vehículo. Pendiente: prueba manual con la clave real; producción sin activar. E-11 cerrada.

**Cambios**
- `apps/backend/src/vehicle-fluids/providers/eni.provider.ts` (nuevo) — API GraphQL de Olyslager: token con `x-oly-customer`/`x-oly-subscription`, solo en memoria, renovado 5 min antes de `exp` (máx. 24 h), una petición en vuelo y un reintento tras 401 en `/data`; `POST /data getType` con id validado (≤ 2^31-1) en variables; enfriamiento de 6 h tras 401/403/429 del token o 403/429 del detalle; `FLUIDS_ENI_API_URL` exige https sin credenciales, query ni hash; normalización con topes y memo de textos.
- `apps/backend/src/vehicle-fluids/lib/fluid-sources.ts` — `plateSearchVia` (fuente que busca la matrícula) y `profilesPerTenantDay` (fichas por taller en 24 h); ENI: `{cascade:false, iadaCross:'MATCH', reuseVehicleIdFrom:['ENI','CASTROL','MOTUL'], plateSearchVia:'CASTROL', profilesPerTenantDay:20}`.
- `apps/backend/src/vehicle-fluids/lib/fluid-profile.types.ts` — `profileBlocked?()` opcional en `FluidsProvider`.
- `apps/backend/src/vehicle-fluids/vehicle-fluids.service.ts` — `lookupVia` (operación horaria única, cupo diario del buscador, variantes guardadas bajo ENI); `select` y `reuseVehicle` no gastan cupo si la fuente está bloqueada o sin cupo diario (cubo `ENI:profile`); `providerStatus`: ENI configurada solo si Castrol también.
- `apps/backend/src/vehicle-fluids/vehicle-fluids.module.ts` — alta de la clase.
- `apps/backend/prisma/schema.prisma` + `migrations/20261216190000_fluid_source_eni` (aditiva).
- `docker-compose.yml`, `docker-compose.prod.yml`, `docker-compose.instance.yml` — `FLUIDS_ENI_API_URL`, `FLUIDS_ENI_CUSTOMER`, `FLUIDS_ENI_SUBSCRIPTION_KEY` vacías.
- `.env.prod.example`, `.env.instance.example` — variables ENI comentadas; prefijo `cdn-oly-moa-customer-prod.azureedge.net/<cliente>/` en `FLUIDS_IMAGE_HOSTS`.
- Frontend `features/vehicleFluids/model/types.ts`, `model/sources.ts` — ENI tras SHELL, logo `eni.png`, buscador `eni-ita.lubricantadvisor.com/es`, sin ficha de producto, `sendsPlate:false`; `lib/providers.ts` y `settings-integraciones-page.tsx` — nota de privacidad (la matrícula puede ir a Castrol; a Eni solo su id).
- Tests: backend `eni.provider.spec`, `vehicle-fluids.eni.spec` (matrícula nunca a Olyslager, clave fuera de logs, errores y respuestas, tenant, cupos), fixtures `eni-type-{144886,7034}.json`, specs de lista de fuentes; frontend `vehicle-fluids-eni.test.tsx`, `sources`, `providers`, `settings-integraciones-fluids` ajustados.

**Decisiones** (D-497 a D-504 en `decisions/LOG.md`)
- Delegación de la búsqueda por matrícula declarada en el registro (`plateSearchVia`), sin `if` de Eni; una fuente delegada aparece configurada solo si su buscador lo está (D-498).
- `profileBlocked?()`: con el enfriamiento del detalle, `select` y reutilizar responden UNAVAILABLE sin gastar cupo ni buscar en Castrol (D-499).
- Eni sin enlace a la ficha PDF: `e-{id}_ESN.pdf` no existe para todos (1503 y 16770 redirigen a la portada; solo `_ENU`) (D-500).
- Tope de 20 fichas de Eni por taller en 24 h, con `peek` antes del cupo horario; reutilizar no cuenta (D-501, decisión del usuario).
- 401/403/429 del token → enfriamiento 6 h; URL de Eni solo https (D-502).
- Imágenes de Eni con prefijo de cliente; no se añade su host a la lista compartida de D-494 (D-503).
- Productos y intervalo del uso de menor `appOrder`; sin código Eni no hay producto; componente sin capacidad, intervalo ni productos se descarta (D-504).

**Verificación**
- Backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 205 suites / 5097.
- Frontend: `pnpm lint` ✅ · `pnpm test` ✅ 175 ficheros / 1509 · `pnpm build` ✅.
- `node scripts/docs/generate.mjs --check` ✅.
- Imágenes reales: 200 sin redirección, PNG 88x160, 22–34 KB.
- Docker local: migración aplicada, backend arranca.
- `qa`: LISTO; nota de flakiness bajo carga en `safe-download.spec` (no relacionada).
- `security`: APTO con 4 P3; 1–3 corregidos; 4 (docs) cerrado con SEC-63 y SEC-55.

**Pendiente / riesgos**
- Prueba manual con la clave real (5502NCV, con y sin perfil de Castrol): la consulta GraphQL reducida no se ha probado contra la API real.
- La clave de la web de Eni puede cambiar o revocarse (D-496, SEC-63).
- Delegar consume el límite de Castrol.
- `finalizeComponents` descarta un componente que solo tiene intervalo y no tiene código.
- Producción: para activar Eni, añadir las 3 `FLUIDS_ENI_*` y el prefijo de imágenes a `.env.prod`.
