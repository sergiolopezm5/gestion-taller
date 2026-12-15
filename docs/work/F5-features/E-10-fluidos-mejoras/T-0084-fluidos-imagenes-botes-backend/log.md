# T-0084 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-15 · iteración 1 · opus/high (orquestado: backend → qa ∥ security → backend)

**Resultado:** hecho — el servidor guarda la imagen de los botes de aceite de motor una vez por instancia y la sirve con endpoint autenticado. Sin pantalla (T-0085). Pendiente: commit y merge del usuario.

**Cambios** (`apps/backend/`)
- `prisma/migrations/20261215120000_fluid_product_images/` — enum `FluidImageStatus` (OK, MISSING); tabla global `FluidProductImage` sin tenantId, único (source, productId).
- `src/common/http/public-address.ts` (nuevo) — `isPublicAddress` con BlockList; IPv6 solo `2000::/3` sin rangos reservados; `createPublicOnlyLookup`.
- `src/common/http/safe-download.ts` (nuevo) — `downloadLimited`: `https.request` con lookup validado, hosts exactos, sin IP literal, sin redirecciones, identity, tope en streaming, 8 s; `DownloadError` definitive/transient.
- `src/common/image/sharp.ts` (movido desde `settings/lib/sharp.ts`; cache(false) y lista blanca de cargadores) e `image-format.ts` (movido de `logo.ts`; el logo no cambia).
- `src/vehicle-fluids/lib/product-image.ts` — firma, tipo y metadata; 64–4096 px; WebP ≤512; timeout de sharp transitorio.
- `src/vehicle-fluids/fluid-image.service.ts` — autoriza contra el perfil ENGINE_OIL del taller; caché negativa; enfriamiento; dedup en vuelo; IADA por og:image con tope 2 MB.
- `src/vehicle-fluids/fluids-limiter.service.ts` — `acquireImage` (60/h por taller) y semáforo propio `runImage` (1 activa, 8 en cola; cola llena → 404 sin cupo).
- `src/vehicle-fluids/vehicle-fluids.controller.ts` — `GET /vehicle-fluids/images/:source/:productId?plate=` (READ_ROLES): 200 image/webp, nosniff, CORP same-origin, `private, max-age=86400`, ETag/304; 404 `FLUIDS_IMAGE_NOT_FOUND` idéntico; 429 `FLUIDS_RATE_LIMITED` con Retry-After.
- `toSaved` sin `imageUrl`; `imageAvailable` en todos los productos.
- `FLUIDS_IMAGE_HOSTS` y `FLUIDS_IADA_SITE_URL` en los tres compose y `.env*.example`.
- Tests: `fluid-image.service.spec.ts`, `fluid-image.http.spec.ts`, `lib/product-image.spec.ts`, `lib/product-image.timeout.spec.ts`, `testing/fake-image-transport.ts`, ampliaciones de `common/http/*.spec.ts`, `fluids-limiter` y `vehicle-fluids.service.spec.ts`.

**Decisiones**
- D-463 — descargas con `https.request` y `lookup` que rechaza IP no pública (la validada es la de conexión).
- D-464 — caché negativa MISSING de 7 días solo para fallos definitivos; transitorios sin fila y enfriamiento de 15 min.
- D-465 — `imageAvailable` en todos los productos; ninguno sale con `imageUrl`.
- D-466 — semáforo propio para imágenes (1 activa, 8 en cola); matiza el prompt.

**Verificación**
- `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 193 suites / 4611 tests · `generate.mjs --check` ✅.
- Docker local reconstruido: migración aplicada, ruta mapeada, 401 sin sesión.
- `qa`: LISTO. `security`: APTO CON CAMBIOS (7 P3). Corregidos en segunda vuelta: página de IADA por descarga segura, rangos IPv6, semáforo propio, timeout de sharp transitorio, motivo not-public, CORP. Aceptado: ADMINISTRATION puede provocar descargas de productos de su taller, con su cupo (SEC-58).

**Pendiente / riesgos**
- No probado en red real. Hosts esperados: castrol.com, www.castrol.com, total-cdn-lmdb.afineo.io y probablemente www.iada.es. TotalEnergies da 403 desde el servidor (SEC-55).
- Perfiles anteriores a T-0081 sin ids: sin imagen hasta «Actualizar».
- Tipo front `imageUrl?` sin uso hasta T-0085.
- Oráculo mínimo entre talleres aceptado (SEC-58).
- `auth-session.http.spec.ts` falló una vez de forma intermitente (no relacionado).
