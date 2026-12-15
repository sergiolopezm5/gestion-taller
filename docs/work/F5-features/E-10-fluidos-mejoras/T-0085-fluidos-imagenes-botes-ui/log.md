# T-0085 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-15 · iteración 1 · opus/bajo-medio (orquestado: frontend → qa)

**Resultado:** hecho — miniatura del bote en cada aceite de motor y refrigerante, con nombre debajo y ampliable. Backend ampliado a COOLANT. Pendiente: prueba del usuario en navegador.

**Cambios**
- `apps/frontend/src/features/vehicleFluids/hooks/use-fluid-product-image.ts` (nuevo) — `useQuery` con `queryKeys.vehicleFluidsImage` (prefijo `vehicle-fluids-image`, con `fetchedAt`); `retry: false`, sin refetch al enfocar, `staleTime` 24 h y tras 429 solo hasta `retryAfterSeconds`; `gcTime` 30 min; 404 y 429 → «sin imagen»; URL `blob:` en un efecto, liberada con `revokeObjectURL`.
- `apps/frontend/src/features/vehicleFluids/components/fluid-product-image.tsx` (nuevo) — miniatura 96 px (recomendado) o 64 px (alternativas), nombre debajo, `Skeleton` mientras carga; sin imagen o con `onError` desaparece; ampliable en `Dialog` con `DialogTrigger` (devuelve el foco).
- `features/vehicleFluids/api/vehicle-fluids-api.ts` — `getFluidProductImageRequest` (fuente, id y matrícula codificados).
- `model/types.ts` — fuera `imageUrl`, dentro `imageAvailable`.
- `components/fluids-result.tsx` — recibe `plate`; alternativas en rejilla de 2/3 columnas que piden su imagen solo al desplegarse.
- `apps/backend/src/vehicle-fluids/lib/fluid-kind.ts` — `FLUID_IMAGE_KINDS` (ENGINE_OIL y COOLANT).
- `apps/backend/src/vehicle-fluids/fluid-profile.store.ts` — `toComponentView` y `findImageProduct` (antes `findEngineOilProduct`) usan `FLUID_IMAGE_KINDS`.
- `features/vehicleFluids/lib/group-components.ts` — `canRequestProductImage` con el mismo conjunto.

**Decisiones**
- Refrigerante con imagen, a petición del usuario — las fuentes dan foto de los refrigerantes (D-468).
- Consulta de imagen con clave propia y `staleTime` dinámico tras 429 — invalidar fluidos no vuelve a bajar blobs; «Actualizar» reintenta (D-471).

**Verificación**
- Backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 193 suites / 4636 tests.
- Frontend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 171 ficheros / 1458 tests vitest + 7/7 node.
- `qa`: LISTO; añadió tests en `fluid-product-image.test.tsx` y `fluids-result.test.tsx`.

**Pendiente / riesgos**
- Los hosts de imágenes reales dependen de la red; TotalEnergies sigue con 403 (SEC-55).
- Perfiles anteriores a T-0081 no tienen `productId` hasta «Actualizar».

## 2026-12-15 · iteración 2 · opus/bajo-medio (orquestado: backend → security → frontend → qa)

**Resultado:** hecho — tras la prueba del usuario: redirecciones seguras, orden de proveedores por tipo, tarjeta rediseñada, enlace a la ficha y desplegables de IADA con scroll.

**Cambios**
- (a) `apps/backend/src/common/http/safe-download.ts` — sigue hasta `MAX_REDIRECTS=3`; cada `Location` pasa `parseTarget` y el mismo `lookup`; temporizador único. Destino `https:` válido con host fuera de la lista → `redirect-host` transitorio (sin fila); lo demás → `redirect` definitivo. Borradas 11 filas MISSING en la BD local (caché). Causa: Castrol `castrol.com` → `www.castrol.com` e IADA `/product/x/` → `/en/product/x/`.
- (b) `features/vehicleFluids/lib/group-components.ts` — `sourceOrder`: aceite y resto Castrol → TotalEnergies → IADA; refrigerante IADA → Castrol → TotalEnergies.
- (c) `components/fluids-result.tsx` — una identificación del vehículo (`primaryVehicleLabel`, la de matrícula); por tipo, bloque `sharedInfo` (capacidad, cambio, motor de «Código: X», notas sin repetir) del primer proveedor que lo da; por proveedor, nombre y «Recomendado» a la derecha, bote, nombre y alternativas plegables; en «Otros», `blocksByKind`.
- (d) `model/types.ts` (`FLUID_PRODUCT_PAGE_URLS`) y `lib/providers.ts` (`productPageUrl`) — enlace a la ficha en pestaña nueva (`noopener noreferrer`). Castrol: `product-finder.html?page=product&id=` (URL del usuario). IADA: `/product/<slug>/`. TotalEnergies sin enlace (TDS en API restringida, 401).
- (e) `shared/ui/entity-picker.tsx` — `onWheel` y `onTouchMove` con `stopPropagation` en `DropdownMenuContent`. Causa: el `RemoveScroll` del Dialog de Radix (overlay) cancelaba la rueda y el `touchmove` de la lista en portal. Test en `entity-picker.test.tsx` reproduce el fallo y pasa.
- «Alternativas» con `min-h-11 lg:min-h-9` (área táctil 44 px).

**Decisiones**
- Orden de proveedores según el tipo de fluido — evita repetir datos y lo pidió el usuario (D-469).
- Bloque común por tipo y una sola identificación del vehículo (D-469).
- Redirecciones seguidas con revalidación de cada salto — SSRF y rebinding siguen cerrados (D-467).
- Enlaces de ficha construidos en el frontend con `productId`, como `FLUID_SOURCE_URLS` (D-470).

**Verificación**
- Backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 193 suites / 4636 tests.
- Frontend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 171 ficheros / 1458 tests vitest + 7/7 node.
- `security`: APTO; sus 3 P3 aplicados (transitorio `redirect-host`, tests del temporizador y de `Location` raras, docs).
- `qa`: LISTO.
- `generate.mjs --check` ✅. Docker local reconstruido con `FLUIDS_IMAGE_HOSTS`.

**Pendiente / riesgos**
- Scroll de los desplegables de IADA no probado en navegador real (no se pudo instalar Playwright); lo cubre el test de jsdom.
- Las URLs de ficha de Castrol e IADA pueden cambiar de formato.
- Siguiente: T-0074 (revisión de seguridad de E-08 y E-10).
