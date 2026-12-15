# T-0072 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-14 · iteración 1 · Opus/high (modo plan)

**Resultado:** hecho — IADA como tercera fuente: cruce automático en `select` y selectores manuales. Pendiente: commit y merge del usuario. Pantalla en T-0073.

**Cambios**
- `apps/backend/src/vehicle-fluids/providers/iada.provider.ts` (`IadaFluidsProvider`) — POST form-urlencoded con `lang=es`; `GetMakeList|GetModelList|GetTypeList` con `endpoint=Makes|Models|Types`; `TypeID2Recommendation` con `params[Type]`; categoría 1.
- `lib/iada-html.ts` — parser con `node-html-parser`; solo extrae texto y pasa por `cleanText`/`finalizeComponents`.
- `lib/iada-match.ts` — cruce Castrol→IADA y desempate (D-422).
- `iada-cache.ts` — `IadaCatalogCache` global 6 h; `IadaTenantCache` (ids servidos por taller) 15 min (D-423).
- `iada.service.ts` — cruce dentro de `select` con presupuesto de 15 s; selectores manuales.
- `fluid-profile.store.ts` — `isEnabled`, `listByPlate`, `save`, `toSaved` compartidos.
- `lib/fluid-kind.ts` — clasificador por nombre, compartido con Castrol. `lib/capacity.ts` nuevo.
- `lib/fetch-json.ts` — `fetchBody` común con `fetchJson` y `fetchText`.
- Endpoints (JwtAuthGuard, TenantGuard, RolesGuard; ADMIN, RECEPTIONIST, MECHANIC):
  - `GET /vehicle-fluids/iada/makes`, `GET /vehicle-fluids/iada/models?makeId=`, `GET /vehicle-fluids/iada/types?modelId=` → `{status: OK|UNAVAILABLE|DISABLED, items?}`.
  - `POST /vehicle-fluids/iada/select {plate,typeId}` → `{status: OK, profile}`, `UNAVAILABLE` o `DISABLED`; 400 `FLUIDS_IADA_NOT_VERIFIED` si el id no es del taller.
  - `POST /vehicle-fluids/select` añade `iada`: `MATCHED {profile}` · `AMBIGUOUS {candidates, preselect?}` · `NONE {preselect?}` · `UNAVAILABLE`.
- `apps/backend/package.json`, `pnpm-lock.yaml` — dependencia `node-html-parser` 9.0.22 (D-426, ADR 0011).
- Entorno: `FLUIDS_IADA_URL` (vacía = desactivado), `FLUIDS_IADA_REFERER` — en `docker-compose*.yml` y `.env.*.example`.
- Fixtures: `muestras/` y `testing/fixtures/` (`iada-types-audi-a5-f5`, `iada-recommendation-audi-a5-50tdi`; `iada-recommendation-malicious` solo en `testing/`).
- Docs: `architecture/deployment-models.md`, `product/features.md` (F-FLUIDS), `architecture/security.md` (SEC-55), `_generated/`.

**Decisiones**
- D-422 — desempate del cruce Castrol→IADA: marca exacta, modelo que empieza por el de Castrol con años solapados (máx. 3), tipo exacto con años solapados; gana el año idéntico — IADA repite el tipo en tramos contiguos.
- D-423 (seguridad) — catálogo global 6 h; ids del cliente solo si se sirvieron al taller en 15 min — ningún id llega a IADA sin verificar (como D-418).
- D-424 — cupo: el cruce va dentro de `select` sin gasto aparte; manuales gastan 1 solo si salen a red; `iada/select` gasta 1 tras verificar — «2 consultas por vehículo» (D-414).
- D-425 (producto) — un perfil `IADA` anterior no se borra si el nuevo cruce no es MATCHED — no perder una elección manual.
- D-426 — `node-html-parser` para HTML de terceros, siempre a texto plano; no se guarda ni reenvía HTML (ADR 0011).

**Verificación**
- Backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 186 suites / 4368 tests (≈100 nuevos en `vehicle-fluids`, que tiene 302).
- `docs --check` ✅.
- qa: LISTO.
- Red real (2026-12-14, script): 5502NCV → MATCHED «Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)», motor 6,1 L DMGA. Castrol 1234BCD (A4 1.9 TDI 81 kW) → MATCHED, motor 3,8 L.
- Docker local con las variables y las 4 rutas mapeadas. Sin llamada autenticada de punta a punta.

**Pendiente / riesgos**
- Cachés en memoria, no compartidas entre réplicas.
- Si IADA cambia el HTML, degrada a `UNAVAILABLE`.
- Cruce en frío: hasta 6 llamadas.
- Sin test contra Postgres real.
- Sin deduplicación de peticiones en vuelo: dos peticiones frías van las dos a IADA.
- `pnpm add` necesitó `--store-dir`: el almacén global de pnpm no era escribible.
- Siguiente: afinar T-0073 con `/nuevo-prompt T-0073` (borrador, con este contrato). Después T-0074.
