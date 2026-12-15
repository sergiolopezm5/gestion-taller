# T-0081 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-15 · iteración 1 · opus/high (modo plan)

**Resultado:** hecho — productos con `productId`, `role` e `imageUrl`; proveedores configurados en `GET`; IADA con categoría (CARS y LCV). Pendiente: commit y merge del usuario.

**Cambios** (`apps/backend/src/vehicle-fluids/`)
- `lib/fluid-profile.types.ts` — `FluidProduct` con `productId`, `role`, `imageUrl`; tipos `Raw*`; `FluidProfileData` v:2; `FluidProviderStatus`; `IADA_CATEGORY_IDS`; `category` en `IadaCandidate` e `IadaPreselect`.
- `lib/product.ts` (nuevo) — `safeProductId`, `safeImageUrl`, `iadaProductSlug`.
- `lib/text.ts` — `finalizeComponents` asigna rol y valida id e imagen; `readStoredComponents` lee cualquier versión con tolerancia.
- `providers/castrol.provider.ts` — id y `packartUrl[0]`; sin nota «Recomendado»; `MAX_ALTERNATES` 5.
- `providers/totalenergies.provider.ts` — `uid` y `packshot`.
- `lib/iada-html.ts` — slug del enlace al producto.
- `providers/iada.provider.ts` — `listMakes(category)`.
- `iada-cache.ts` — categoría en las claves; tipo `make`; `find` devuelve la categoría.
- `iada.service.ts` — catálogo por categoría; cruce CARS→LCV; TotalEnergies busca la marca en CARS y luego en LCV; `isConfigured`; re-chequeo del presupuesto al salir de la cola del limitador.
- `vehicle-fluids.service.ts` — `providers` en `list`.
- `vehicle-fluids.controller.ts`, `dto/fluids.dto.ts` — `IadaMakesQueryDto`, `iada/makes?category=`.
- `fluid-profile.store.ts` — escribe v:2; lectura normalizada de v:1.
- Tests: `lib/product.spec.ts` (nuevo) y specs de los módulos tocados.

**Decisiones**
- D-453 — `productId`, `role` e `imageUrl` en cada producto; v:2 con normalización al leer, sin migración.
- D-454 — categorías de IADA `CARS` y `LCV`; ids de marca por categoría; marcas servidas al taller (15 min).

**Verificación**
- `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 187 suites / 4419 tests · `generate.mjs --check` ✅.
- Prueba real contra IADA (provider compilado): LCV 61 marcas, CARS 156; Renault (EU) con id distinto por categoría; Master III encontrada; `productId` `larius-2290-5w30-c2`.
- Docker local reconstruido (`FLUIDS_*` vacías en local).
- `security` (revisión del diff): APTO. P3 corregidos: `imageUrl` rechaza `(`, `)` y `;`; una llamada encolada en el limitador no sale con el presupuesto vencido (test de regresión que falla sin el arreglo).

**Pendiente / riesgos**
- P3 abierto, condición de T-0084 y T-0085 y SEC-55: `imageUrl` no limita host. Exigir lista de dominios, DNS sin IP privadas, `redirect:'error'` y no pintarla directamente.
- P3 aceptado: el cruce puede hacer hasta ~11 llamadas con caché fría (acotado por los 15 s y 1 operación de cupo).
- `iada/models` exige marca servida en 15 min; el front refresca cada 10 min.
- El front aún no usa los campos nuevos (T-0082, T-0083, T-0085).
- Corregida una línea rota en `docs/STATUS.md` (`\1**T-0074…`).
