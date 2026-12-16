# T-0089 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-16 · iteración 1 · opus/high (orquestado: backend, frontend, qa, security, docs-keeper)

**Resultado:** hecho — Shell como fuente de datos (matrícula → variante → capacidades, productos con imagen del bote y notas e intervalos) y botón con logo; prefijo de ruta en `FLUIDS_IMAGE_HOSTS`. Pendiente: sin tope diario en Shell (decisión del usuario); producción sin activar.

**Cambios**
- `apps/backend/prisma/migrations/20261216170000_fluid_source_shell/` — migración aditiva: SHELL en `FluidSource`.
- `apps/backend/src/vehicle-fluids/providers/shell.provider.ts` (nuevo) — matrícula por `vrm_search`, detalle por `equipment/{id}`; id `^[A-Za-z0-9_-]{1,64}$`; enfriamiento 6 h tras 403/429 con `plateSearchBlocked`; `nodeText` sin recursión; memo de textos.
- `apps/backend/src/vehicle-fluids/lib/oats.ts` (nuevo) — `oatsKind`, `lastParenthesis`, `kwFrom`, `yearOf`, extraídos de TotalEnergies.
- `apps/backend/src/vehicle-fluids/lib/fluid-sources.ts` — `{source:'SHELL', cascade:false, iadaCross:'PRESELECT'}`.
- `apps/backend/src/vehicle-fluids/vehicle-fluids.module.ts` — `ShellFluidsProvider` en `FLUIDS_PROVIDER_CLASSES`.
- `apps/backend/src/common/http/allowed-targets.ts` (nuevo) — entradas `host` o `host/ruta/`; comparación por segmentos; rechaza `..`, `%2e`, `%2f`, `%5c`, `\` y `//` en la ruta cruda; hosts compartidos sin ruta se ignoran con aviso.
- `apps/backend/src/common/http/safe-download.ts` — destino validado en la URL inicial y en cada redirección; fuera del prefijo = `redirect-host` transitorio (D-464).
- `apps/backend/src/vehicle-fluids/fluid-image.service.ts` — chequeo previo con prefijo; aviso sin ruta completa.
- `docker-compose.yml`, `docker-compose.prod.yml`, `docker-compose.instance.yml`, `.env.prod.example`, `.env.instance.example` — `FLUIDS_SHELL_BASE_URL` (vacía = desactivado); `s3.amazonaws.com/oats.packshots/` documentado en `FLUIDS_IMAGE_HOSTS`.
- `apps/frontend/src/features/vehicleFluids/model/types.ts`, `model/sources.ts` — SHELL tras MOTUL; sin ficha de producto; buscador lubematch de shell.es.
- `apps/frontend/src/features/vehicleFluids/assets/shell.png` — recortado a 180x52 (márgenes blancos).
- `apps/frontend/src/features/settings/pages/settings-integraciones-page.tsx` — texto de privacidad con Shell.
- Tests: backend `shell.provider.spec`, `vehicle-fluids.shell.spec`, `allowed-targets.spec`; ampliados `safe-download.spec`, `fluid-image.service.spec`, `iada.service.spec`, `vehicle-fluids.*.spec`; fixtures `testing/fixtures/shell-*`. Frontend `vehicle-fluids-shell.test.tsx`, `sources.test`, `providers.test`, `settings-integraciones-fluids.test`.

**Decisiones**
- D-491 a D-494 en `decisions/LOG.md`: permiso de Shell confirmado; sin tope diario y enfriamiento 6 h; cruce IADA `PRESELECT`; host compartido sin ruta ignorado. D-490 (prefijo de ruta) ya existía.

**Verificación**
- Backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 203 suites / 4987.
- Frontend: `pnpm lint` ✅ · `pnpm test` ✅ 174 ficheros / 1503 · `pnpm build` ✅.
- `node scripts/docs/generate.mjs --check` ✅.
- Imágenes reales de S3: 200 sin redirección, 440–674 KB, 778x1000 px (dentro de 1 MB y 4096 px).
- Docker local (usuario): migración aplicada, Shell activado por entorno; prueba manual aprobada.
- `qa`: LISTO.
- `security`: APTO con 4 P3, corregidos: sin enfriamiento ante bloqueo; host compartido solo-host sin aviso; recursión en `nodeText`; `cleanText` sin memo.

**Pendiente / riesgos**
- Sin tope diario: hasta 30 búsquedas/hora por taller a Shell (SEC-55).
- Un bote mayor de 1 MB se queda sin imagen.
- Producción: al activar Shell, añadir `FLUIDS_SHELL_BASE_URL` y `s3.amazonaws.com/oats.packshots/` a `FLUIDS_IMAGE_HOSTS` en `.env.prod`. Una entrada solo-host de un host compartido deja de valer.
- Alcance: Eni en T-0090; Petronas sin resultado directo (D-489).
