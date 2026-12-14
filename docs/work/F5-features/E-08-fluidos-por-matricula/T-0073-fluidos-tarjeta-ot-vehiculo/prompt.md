---
id: T-0073
titulo: Fluidos, tarjeta en la OT y en la ficha del vehículo
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: preparado
creado: 2026-12-14
epica: E-08
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0073-fluidos-tarjeta-ot-vehiculo
depende_de: [T-0071, T-0072]
---

# T-0073 · Fluidos, tarjeta en la OT y en la ficha del vehículo

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0073`.
¿Por qué esta configuración? Solo frontend y con el contrato ya cerrado (sonnet), pero con muchos estados y una cascada de selectores: esfuerzo alto y modo plan para aprobar el diseño de la tarjeta antes de escribir.

## Objetivo

Una tarjeta «Fluidos y capacidades» en el panel de vehículo de la OT (también con matrícula temporal) y en la ficha del vehículo. Con la matrícula, el mecánico pulsa «Consultar fluidos», elige variante si hay varias, elige tipo en IADA si el cruce no es único, y ve el resultado (aceite, capacidades con filtro, refrigerante, caja, frenos, dirección) con la fuente de cada dato, la fecha y «Actualizar». El ADMIN activa o apaga la función en Integraciones.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-08-fluidos-por-matricula/analisis.md`, sección «Frontend», y los `log.md` de T-0071 y T-0072 (contrato real, abajo resumido).
- `apps/backend/src/vehicle-fluids/lib/fluid-profile.types.ts`: tipos que el front replica (`SavedFluidProfile`, `FluidComponent`, `FluidVariant`, `IadaOption`, `IadaCandidate`, `IadaPreselect`, `IadaCross`).
- `apps/backend/src/vehicle-fluids/vehicle-fluids.controller.ts` y `dto/fluids.dto.ts`: rutas y validaciones.
- `apps/frontend/src/features/workOrders/components/work-order-info-panel.tsx:269` (sección «Vehículo»; matrícula en `order.vehicle.plate` o `temporaryVehiclePlate`) y `work-order-summary-cards.tsx:328` (mismo dato en la vista resumen).
- `apps/frontend/src/features/vehicles/pages/vehicle-detail-page.tsx:249` (panel «Datos del vehículo»).
- `apps/frontend/src/features/settings/pages/settings-integraciones-page.tsx:45` (`IntegrationRow` de la matrícula, plantilla del interruptor) y `features/settings/model/types.ts:15` (añadir `fluidsLookupAllowed` y `fluidsLookupEnabled`; comprobar que `GET /settings` ya los devuelve, `PUBLIC_SELECT` en `settings.service.ts:21`).
- `apps/frontend/src/shared/api/query-keys.ts`, `docs/architecture/design-system.md` y `docs/architecture/frontend.md`.

## Contrato del backend (ya hecho en T-0071 y T-0072)

Todas las rutas con JWT; `lookup`, `select` e `iada/*` para ADMIN, RECEPTIONIST y MECHANIC; `GET /vehicle-fluids` también para ADMINISTRATION (solo lectura). Las respuestas son 200 con `status`; los errores reales son 400 y 429.

| Ruta | Respuesta |
|---|---|
| `GET /vehicle-fluids?plate=` | perfiles guardados de esa matrícula (`SavedFluidProfile[]`: `source` CASTROL\|TOTALENERGIES\|IADA, `vehicleLabel`, `fetchedAt`, `components[]`). Sirve aunque la función esté apagada |
| `POST /vehicle-fluids/lookup {plate, source?}` | `OK {source, variants[]}` · `NOT_FOUND {tried}` · `UNAVAILABLE {tried}` · `DISABLED` |
| `POST /vehicle-fluids/select {plate, source, sourceVehicleId}` | `OK {profile, iada}` con `iada` = `MATCHED {profile}` · `AMBIGUOUS {candidates, preselect?}` · `NONE {preselect?}` · `UNAVAILABLE`; o `UNAVAILABLE` · `DISABLED` |
| `GET /vehicle-fluids/iada/makes`, `/models?makeId=`, `/types?modelId=` | `{status: OK\|UNAVAILABLE\|DISABLED, items?: IadaOption[]}` |
| `POST /vehicle-fluids/iada/select {plate, typeId}` | `OK {profile}` · `UNAVAILABLE` · `DISABLED` |
| Errores | 400 `FLUIDS_VARIANT_NOT_VERIFIED` / `FLUIDS_IADA_NOT_VERIFIED` (la variante o el tipo caducó: repetir la búsqueda); 429 `FLUIDS_RATE_LIMITED` con `retryAfterSeconds` y cabecera `Retry-After` |

Reglas del flujo: el cruce con IADA ocurre dentro de `select` (no hay llamada aparte); el id de variante vale 15 min tras el `lookup`; un perfil IADA anterior no se borra si el nuevo cruce no es `MATCHED` (D-425); `capacityText` es lo que se muestra, `capacityL` es solo un aproximado.

## Requisitos / criterios de aceptación

- [ ] Carpeta `apps/frontend/src/features/vehicleFluids/` con `api/`, `model/types.ts`, hooks de TanStack Query y componentes; claves nuevas en `shared/api/query-keys.ts`; peticiones solo con `httpRequest()`. La tarjeta recibe la matrícula (`plate`) y se monta tanto en la OT como en la ficha, sin duplicar lógica.
- [ ] Tarjeta con estos estados: **oculta** si el plan no lo permite (`fluidsLookupAllowed` falso) y no hay perfiles guardados; **apagado por el taller** (`fluidsLookupEnabled` falso) o rol sin permiso de consulta: solo se ven los perfiles guardados, sin botón; **vacío** con «Consultar fluidos»; **consultando** (spinner, botón deshabilitado); **elegir variante** (diálogo con `variants[]`, etiqueta, años y kW; si solo hay una variante, se selecciona sola); **elegir tipo de IADA** (`AMBIGUOUS`: lista de `candidates`; `NONE` o a petición: selectores en cascada marca → modelo → tipo, con `preselect` rellenado); **resultado**; **fuente no disponible** (`UNAVAILABLE` o `NOT_FOUND`) con texto claro y el enlace al buscador oficial de la fuente; **límite** (429) con «Inténtalo en N min» y sin botón; **caducado** (400 `*_NOT_VERIFIED`) que repite el `lookup` automáticamente o avisa de pulsar de nuevo.
- [ ] Resultado: una fila por componente (aceite de motor con capacidad y, si existe, filtro; refrigerante; cajas; frenos; dirección; el resto en «Otros») con `capacityText`, productos con su nota, intervalo y notas; insignia con la fuente de cada bloque (si Castrol/TotalEnergies e IADA traen el mismo `kind`, se ven los dos); al pie, «Consultado el …» y «Actualizar» (repite el flujo). Todo el texto de terceros se pinta como texto, nunca como HTML.
- [ ] Un perfil guardado se muestra al abrir la OT o la ficha sin gastar consultas (solo `GET /vehicle-fluids`); el flujo de consulta solo se dispara al pulsar el botón.
- [ ] Interruptor en `settings-integraciones-page.tsx` con `IntegrationRow` («Consulta de fluidos por matrícula»), solo editable por ADMIN y bloqueado si el plan no lo permite, con texto que diga qué se envía (solo la matrícula) y a quién (Castrol, TotalEnergies e IADA).
- [ ] Solo tokens semánticos y primitivas del sistema de diseño (nada de hex, paleta ni `text-[Npx]`); accesible con teclado y lector (diálogos Radix); en móvil (iPhone) la tarjeta, el diálogo y los selectores no desbordan ni tapan el teclado.
- [ ] Tests (Vitest + Testing Library, `httpRequest` simulado): cada estado de la tarjeta; el flujo `lookup` → variante → `select` con `MATCHED`, con `AMBIGUOUS` y con `NONE`; 429; 400 caducado; función apagada sin botón pero con perfil guardado; matrícula temporal en la OT; el interruptor de Integraciones.
- [ ] Docs: `node scripts/docs/generate.mjs`; fila F-FLUIDS en `docs/product/features.md` (pantalla y rutas); si cambia `GET /settings`, anotarlo.
- [ ] Changelog: `- AAAA-MM-DD · T-0073 · F-FLUIDS · Nuevo: «Fluidos y capacidades» en la OT y en la ficha del vehículo: aceite, capacidades, refrigerante, caja, frenos y dirección a partir de la matrícula (se activa por plan; el taller lo enciende en Ajustes → Integraciones).` (fecha de cierre).

## Fuera de alcance

- Cambios en el backend, salvo exponer `fluidsLookupAllowed`/`fluidsLookupEnabled` en `GET /settings` si faltaran (en ese caso, test incluido y avisar).
- Consultar automáticamente al crear la OT; imprimir o añadir los fluidos al PDF de la OT.
- Motos, camiones y maquinaria. Vista de la TV.
- La revisión de seguridad (T-0074).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Dónde va exactamente la tarjeta en la OT: la propuesta es dentro de la sección «Vehículo» del panel, plegada con «Fluidos y capacidades» cuando hay perfil. Enseñar el boceto en el plan y confirmar.
- Enlace al buscador oficial: confirmar con el usuario las tres URLs públicas (van como constantes del front, sin dominios en el backend).

## Plan sugerido por agente

1. **frontend**: tipos y API, hooks, tarjeta con sus estados, diálogos de variante y de tipo de IADA, integración en la OT y la ficha, interruptor en Integraciones.
2. **qa**: tests de los estados y flujos; revisión en móvil con el stack local.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local (docker-compose up): pnpm tenant:features --fluids-lookup on; activar en Ajustes → Integraciones;
# abrir una OT con 5502NCV (1 variante: se elige sola, cruce MATCHED) y con 1234BCD (4 variantes); repetir en la ficha y en iPhone.
```
