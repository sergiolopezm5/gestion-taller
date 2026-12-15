# T-0074 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-15 · iteración 1 · opus/high

**Resultado:** hecho — revisión de E-08 y E-10 (security → backend → qa → security). Primera auditoría NO APTO (2 P2 de disponibilidad); segunda pasada APTO; qa LISTO.

**Cambios**
- `apps/backend/src/common/http/fetch-with-timeout.ts` — `fetchTextWithTimeout`: plazo de 8 s para petición y lectura, tope de 2 MB en streaming, abort y `cancel()` (SEC-59). `fetchWithTimeout` sin cambios.
- `apps/backend/src/vehicle-fluids/lib/fetch-json.ts` — usa `fetchTextWithTimeout` (SEC-59).
- `apps/backend/src/vehicle-fluids/fluids-limiter.service.ts` — `run(tenantId, fn)`: 2 activas en total, 1 por taller, cola de 3 por taller (llena: «no disponible»), turno rotatorio y 10 s de espera máxima (SEC-60). Constantes en `lib/fluid-profile.types.ts`.
- `apps/backend/src/vehicle-fluids/vehicle-fluids.service.ts`, `iada.service.ts` — llamantes del limitador por taller.
- `apps/backend/src/vehicle-fluids/vehicle-fluids.service.ts` — `select` verifica la variante antes de gastar cupo (H4).
- `apps/backend/src/vehicle-fluids/lib/iada-site.ts` (nuevo) — origen exacto de `FLUIDS_IADA_SITE_URL`; usado en `lib/product.ts` y `fluid-image.service.ts` (H6, D-473).
- `apps/backend/package.json`, `pnpm-lock.yaml` — `node-html-parser` fijado a `9.0.22` (H7).
- `apps/frontend/src/features/settings/pages/settings-integraciones-page.tsx` — texto del interruptor sobre qué datos salen a cada proveedor (H5) y su test.
- `.env.prod.example`, `.env.instance.example`, `docs/architecture/deployment-models.md` — `FLUIDS_TOTAL_*` sin definir en producción (H3, D-472).
- Tests nuevos: `fetch-with-timeout.spec.ts`, `lib/fetch-json.spec.ts`, `fluids-limiter.service.spec.ts`, `iada.service.spec.ts` (cruce de T2 con T1 saturando), `vehicle-fluids.service.spec.ts` (H4), `lib/product.spec.ts` (H6 y origen no exacto), `vehicle-fluids.interruptores.spec.ts` (interruptores apagados sin red; `PUT /settings` no cambia `fluidsLookupAllowed`; 403 a roles que no son ADMIN), `vehicle-fluids.http.spec.ts` (A/B de `iada/makes` → `models`).
- `docs/architecture/security.md` — SEC-55 al día; SEC-59 a SEC-62 nuevas.

**Decisiones**
- D-472 — TotalEnergies apagado por entorno (`FLUIDS_TOTAL_*` sin definir en producción) mientras `equipment` dé 403 por WAF — con la fuente activa se gastan 2 operaciones sin resultado y la matrícula sale a un tercero (RGPD, minimización); se apaga por entorno y no quitando código (regla 10). Lo eligió el usuario.
- D-473 — el slug de producto de IADA solo se acepta si el enlace es exactamente `<FLUIDS_IADA_SITE_URL>/product/<slug>/` — la regla 10 prohíbe dominios en el código; validación estricta, un valor raro rechaza.
- D-474 — limitador de salida por taller (2 en total, 1 por taller, cola 3, turno rotatorio, 10 s) — con la FIFO global un taller acaparaba las salidas; una operación reservada que no sale gasta cupo de su taller. Sigue en memoria (D-100).

**Verificación**
- backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` 195 suites / 4671 tests ✅ en 3 ejecuciones seguidas (una anterior falló un test una vez, sin repetirse; inestable por carga ya conocido).
- frontend: `pnpm lint` ✅ · `pnpm build` ✅ · Vitest 171 ficheros / 1458 tests ✅.
- `node scripts/docs/generate.mjs --check` ✅.
- Docker local reconstruido; el backend arranca.
- security segunda pasada: APTO. qa: LISTO.

**Pendiente / riesgos**
- Producción `.env`: dejar sin definir `FLUIDS_TOTAL_*`; definir `FLUIDS_IADA_SITE_URL=https://www.iada.es` si se usa IADA (sin ella, los productos de IADA quedan sin enlace ni imagen).
- SEC-62: `ai/lib/http.ts` necesita la misma corrección que H1 (candidata a tarea nueva). Resto de P3 aceptados en SEC-62.
- SEC-61: TotalEnergies apagado; reactivar solo con acceso oficial o si el WAF lo permite (D-413).
