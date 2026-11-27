# T-0013 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-11-27 · iteración 1 · opus/high (orquestador) + qa + security

**Resultado:** hecho — panel del contrato v1 en `platform-web`. Solo UI: `platform-api` sin cambios.

**Cambios**
- `features/instances/components/instance-status-section.tsx` — estado reportado, último contacto "hace X", IP, "Sin contacto" derivado y "Aún no ha contactado".
- `features/instances/components/instance-alerts-section.tsx` — alertas abiertas, resolver y ver resueltas.
- `features/instances/components/instance-key-section.tsx` — rotar, revocar o "Emitir token de registro" (OWNER + reauth); `confirmName` en SaaS; token una vez con `OneTimeSecretDialog` (`gcTime: 0` + `reset`).
- `features/instances/pages/instance-detail-page.tsx` — compone las secciones; recuento de talleres por estado; lista de talleres también en dedicadas.
- `features/instances/pages/instances-page.tsx` — badges "Sin contacto" y nº de alertas abiertas.
- `features/tenants/components/adopted-tenants-block.tsx` — "Por asignar" (ADOPTED): nombre + cliente (fijo en dedicada, selector en SaaS).
- `features/tenants/components/tenants-section.tsx`, `pages/tenant-detail-page.tsx` — ficha de taller: "Sin dueño asignado", usuarios activos, features en uso, aviso de marcador en adoptados.
- `features/home/pages/home-page.tsx`, `features/overview/use-overview.ts` — tarjetas "Sin contacto" y "Alertas abiertas".
- `features/instances/model/types.ts`, `api/instances-api.ts`, `hooks/use-instances.ts`, `features/tenants/{api,hooks,model}/*` — tipos ampliados; etiquetas en español de enums con fallback literal (`Object.hasOwn`, `typeof`); mutaciones resolve/rotateKey/revoke/assign.
- `shared/api/query-keys.ts` — `queryKeys.instances.alerts`.
- `shared/lib/format.ts` — `formatRelative`, `formatMegabytes`.
- `features/instances/contract-panel.test.tsx` — 39 tests, incl. textos hostiles (4 payloads × 3 escenarios).

**Decisiones**
- Estado "Sin contacto" derivado en el front, misma regla y umbral fijo (45 min) que `/overview` — `NO_CONTACT_MS` (D-068).
- `adoptionId` no se expone en la vista de taller; se usa `platformRef` (D-069).
- Enums y valores informados por una instancia: etiqueta en español o texto literal si son desconocidos; tipo inesperado → "—" (D-070).

**Verificación**
- `platform-web`: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 71/71 (32 previos + 39).
- `node scripts/docs/generate.mjs --check` ✅.
- Stack de plataforma levantado en local: `/v1/register` responde 401 a token falso ✅.
- `security`: APTO. Sin P1/P2; el P3 de robustez de tipos se aplicó.
- `qa`: LISTO.

**Pendiente / riesgos**
- Sin test: badge del listado `/instancias`, cancelar el TOTP en rotar/revocar, errores de asignar/resolver.
- Límite de 200 alertas en "ver resueltas" sin paginar.
- "Por asignar" con más de 100 adoptados: solo muestra el total.
- El uso conjunto taller↔plataforma llega con T-0008a (la app del taller aún no habla con la plataforma).
- Siguiente de la épica: afinar T-0006 o T-0008a (ver `docs/STATUS.md`).
