---
id: T-0083
titulo: Fluidos, proveedor elegido con logos, restantes al final y categoría de IADA
fase: F5-features
tipo: ui
feature: F-FLUIDS
prioridad: P2
estado: preparado
creado: 2026-12-15
epica: E-10
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0083-fluidos-ui-proveedores-iada-categoria
depende_de: [T-0081, T-0082]
---

# T-0083 · Fluidos, proveedor elegido con logos, restantes al final y categoría de IADA

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0083`.
¿Por qué esta configuración? Solo frontend y con el contrato ya hecho (T-0081); el flujo de consulta tiene varios estados y conviene aprobar el plan antes de tocarlo.

## Objetivo

Terminar D-450 y D-451. T-0082 ya puso los botones con logo al pie del resultado; falta que **también la primera consulta** sea por proveedor (hoy el estado vacío sigue con un solo «Consultar fluidos» que lanza la cascada automática), que tras un fallo, una cancelación o una consulta a medias se ofrezcan los proveedores restantes, y que IADA permita elegir **Turismos** o **Comerciales < 7,5 t** (furgonetas).

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y los `log.md` de T-0081 (contrato: `providers`, categoría, `category` en candidatos) y T-0082 (D-455 a D-459).
- `apps/frontend/src/features/vehicleFluids/components/vehicle-fluids-card.tsx:94-140` (estado vacío con `flow.start()` sin fuente; `FlowNotice` de `unavailable`, `iada-unavailable` y `stale`, con el texto «Pulsa de nuevo en «Consultar fluidos»»).
- `components/fluids-provider-buttons.tsx` (botones con logo; `actionLabel`; texto «Consultar en otro proveedor») y `components/fluids-result.tsx:181` (donde se montan al pie).
- `hooks/use-fluids-flow.ts` (`lookup(source?)`, `handleError(error, () => lookup())` en `selectIadaType`, `openIada`, `cancel`) y `hooks/fluids-flow-reducer.ts` (estados).
- `components/fluids-iada-dialog.tsx` (`Cascade` marca → modelo → tipo; candidatos de IADA; «Ninguno coincide: buscar a mano») y `hooks/use-iada-options.ts` (`useIadaMakes` sin categoría).
- `api/vehicle-fluids-api.ts:27` (`getIadaMakesRequest` sin parámetro), `model/types.ts` (añadir `category` a `IadaCandidate` e `IadaPreselect`; `FluidProviderStatus`) y `shared/api/query-keys.ts:28-31` (`fluidsIadaMakes` sin categoría).
- Backend, solo lectura: `apps/backend/src/vehicle-fluids/lib/fluid-profile.types.ts:148` (`IADA_CATEGORY_IDS = { CARS, LCV }`) y `vehicle-fluids.controller.ts:89` (`GET /vehicle-fluids/iada/makes?category=CARS|LCV`, por defecto `CARS`).

## Requisitos / criterios de aceptación

- [ ] **Primera consulta por proveedor (D-450)**: el estado vacío deja de tener el botón único «Consultar fluidos»; muestra `FluidsProviderButtons` con los proveedores configurados (`providers` de `GET`; los no configurados no salen) y un texto que explica qué se envía (solo la matrícula a Castrol y TotalEnergies; IADA no recibe la matrícula, se elige el vehículo). Castrol y TotalEnergies llaman a `lookup` con su `source`; IADA abre su cascada. Ninguna acción de pantalla llama ya a `lookup` sin `source` (el cambio en `selectIadaType`, que reintenta con `lookup()` sin fuente, usa la última fuente consultada o se limita a `STALE`).
- [ ] **Restantes al final (D-450)**: con perfil guardado, al pie del resultado se ven los proveedores **no consultados** como acción principal («Consultar en X») y los ya consultados como «Actualizar con X»; la etiqueta de grupo deja de decir «otro proveedor» cuando no hay ninguno pendiente. Tras un fallo (`unavailable`, `iada-unavailable`, 403 de TotalEnergies), una cancelación del diálogo de variante o de IADA, o un `stale`, la tarjeta vuelve al estado con los proveedores restantes visibles (con o sin perfil previo) y el aviso nombra la fuente que falló («TotalEnergies no está disponible ahora»), con el enlace a su buscador oficial y sin ofrecer reintentar a ciegas el mismo.
- [ ] **Categoría de IADA (D-451)**: el diálogo de IADA tiene un selector de dos opciones, «Turismos» y «Comerciales < 7,5 t» (control segmentado o radio, del sistema de diseño), antes de marca/modelo/tipo. Por defecto `CARS`; si la preselección o el candidato trae `category`, se usa esa (un cruce que acabó en `LCV` abre en comerciales). Cambiar de categoría vacía marca, modelo y tipo y vuelve a pedir las marcas con `?category=`. `makes` y `models`/`types` llevan la categoría en su clave de TanStack Query (`queryKeys.fluidsIadaMakes(category)`), de modo que no se mezclan listas, y se siguen tirando ante `FLUIDS_IADA_NOT_VERIFIED` (D-433).
- [ ] Candidatos de IADA: si hay candidatos de ambas categorías, cada uno indica «Turismo» o «Comercial» además de su etiqueta.
- [ ] Solo tokens semánticos y primitivas del sistema de diseño; los logos siguen siendo recursos del front (`features/vehicleFluids/assets/`), sin URLs externas; táctil de 44 px en móvil; accesible con teclado y lector.
- [ ] Tests (Vitest + Testing Library, `httpRequest` simulado): estado vacío con los tres logos y solo los configurados; consulta por Castrol y por TotalEnergies envía `source`; nunca `lookup` sin `source` desde la pantalla; fallo de un proveedor → aviso con su nombre y los otros siguen ofrecidos; cancelar el diálogo de variante o de IADA los devuelve; con perfil, pendientes como «Consultar en X» y consultados como «Actualizar con X»; selector de categoría (por defecto turismos, `category` de la preselección, cambio vacía la selección, `?category=LCV` en la petición, claves separadas); `stale` sin texto de «Consultar fluidos».
- [ ] Docs: `node scripts/docs/generate.mjs --check` y la fila F-FLUIDS de `docs/product/features.md`.
- [ ] Changelog: `- AAAA-MM-DD · T-0083 · F-FLUIDS · Mejora: los fluidos se consultan eligiendo el proveedor (Castrol, TotalEnergies o IADA) y, si uno falla, quedan los demás a mano; IADA permite elegir turismos o comerciales de menos de 7,5 t (furgonetas).`

## Fuera de alcance

- Cambios en el backend (si falta algo del contrato, parar y avisar).
- Imágenes de botes (T-0084 y T-0085).
- Quitar la cascada automática del backend (`lookup` sin `source` sigue existiendo por compatibilidad).
- Confirmar en iPhone los diálogos de IADA y de variante, que se pintan fuera del drawer (pendiente de T-0082): se prueba a mano al terminar.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna. Texto de la segunda opción de categoría: «Comerciales < 7,5 t» (como lo pidió el usuario); el nombre real en IADA puede variar.

## Plan sugerido por agente

1. **frontend**: estado vacío por proveedor, avisos por fuente, restantes al pie, categoría en el diálogo, claves y API.
2. **qa**: tests de flujo y de categoría; repaso en móvil con el stack local.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local (docker-compose up; pnpm tenant:features --fluids-lookup on; FLUIDS_* en el entorno):
# 5502NCV con Castrol; 1234BCD con TotalEnergies (select bloqueado por WAF → aviso y Castrol/IADA a mano);
# IADA → Comerciales: Renault (EU) → Master; repetir en iPhone.
```
