# T-0083 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-15 · iteración 1 · opus-5.5/bajo (orquestado con /ejecutar)

**Resultado:** hecho — consulta por proveedor desde el estado vacío, restantes al final e IADA con categoría. Aprobada por el usuario.

**Cambios**
- `features/vehicleFluids/components/vehicle-fluids-card.tsx` — estado vacío muestra los proveedores (sin «Consultar fluidos»); avisos nombran la fuente; `stale` pide volver a elegir; botones de proveedor debajo del aviso y sin la fuente que acaba de fallar.
- `features/vehicleFluids/components/fluids-provider-buttons.tsx` — dos grupos con etiqueta, «Consultar en» y «Actualizar con»; prop `exclude`.
- `features/vehicleFluids/components/fluids-result.tsx` — ya no pinta los botones.
- `features/vehicleFluids/lib/providers.ts` (nuevo, + test) — `configuredSources`, `providerPrivacyNote`, `consultedBySource`.
- `features/vehicleFluids/hooks/use-fluids-flow.ts` — `start` y `lookup` exigen `source`; `iadaOriginRef`; guarda por matrícula en `applySelect`.
- `features/vehicleFluids/hooks/fluids-flow-reducer.ts` — `unavailable` con `reason` (`not-found` | `unavailable`).
- `features/vehicleFluids/components/fluids-iada-dialog.tsx` — selector Turismos / Comerciales < 7,5 t; categoría inicial desde preselect o candidato, o CARS; cambiarla vacía la cascada; insignia si los candidatos mezclan categorías.
- `features/vehicleFluids/hooks/use-iada-options.ts`, `api/vehicle-fluids-api.ts` (`getIadaMakesRequest(category)`), `model/types.ts` (`IadaCategory`), `shared/api/query-keys.ts` (claves con categoría).
- Tests: `vehicle-fluids-card.test.tsx` (adaptado, +20), `vehicle-fluids-provider.test.tsx` (adaptado, + regresión de la matrícula anterior), `fluids-quick-access.test.tsx` (adaptado, +1), `fluids-flow-reducer.test.ts`, `lib/providers.test.ts`.

**Decisiones**
- D-460 — dos grupos de proveedor y la fuente que falla no se ofrece mientras dura su aviso — termina D-450.
- D-461 — `FLUIDS_IADA_NOT_VERIFIED` repite la consulta de la fuente que abrió el cruce; IADA abierta a mano queda «caducado» — no se gasta cupo sin acción del usuario.
- D-462 — categoría de IADA con radiogroup y en las claves de query — los ids cambian por categoría (D-454).

**Verificación**
- `pnpm lint` ✅ · `pnpm build` ✅ · Vitest 1416 tests en 168 ficheros ✅ (104 de fluidos) · `generate.mjs --check` ✅.
- QA (agente `qa`): veredicto NO LISTO por un bug medio, corregido. Una respuesta de `select` en vuelo de la matrícula anterior fijaba `iadaOriginRef` y disparaba un `lookup('CASTROL')` no pedido. Corregido con guarda por matrícula en `applySelect` y test de regresión.
- Docker local: frontend reconstruido; prueba manual del usuario aprobada.

**Pendiente / riesgos**
- Confirmar en iPhone los diálogos de IADA y de variante (vienen de T-0082).
- Mejora anotada: los radiogroups de los diálogos de fluidos no tienen navegación con flechas (mismo patrón previo, no es regresión).
- Siguiente de la épica: T-0084 (imágenes de botes backend; afinar con `/nuevo-prompt T-0084`).
