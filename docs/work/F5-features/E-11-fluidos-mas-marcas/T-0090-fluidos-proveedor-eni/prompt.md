---
id: T-0090
titulo: Fluidos, proveedor Eni
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: preparado
creado: 2026-12-16
epica: E-11
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0090-fluidos-proveedor-eni
depende_de: [T-0088]
---

# T-0090 · Fluidos, proveedor Eni

## Objetivo

El mecánico pulsa **Eni** en una matrícula y ve capacidades, productos Eni con su bote, ficha e intervalos, igual que con Castrol, Motul y Shell. Eni no busca por matrícula desde el servidor (pide reCAPTCHA y **no se toca**): el vehículo sale de Castrol o Motul, que comparten ids, y el detalle de Eni se pide con ese id (D-477, D-495).

## Contexto mínimo

- `../analisis.md` (sección Eni), `../muestras/eni-query-getType.json` (consulta GraphQL y variables), `../muestras/eni-recommendation-{144886,7034}.json` (respuestas reales, fixtures) y `../T-0089-fluidos-proveedor-shell/log.md`.
- `apps/backend/src/vehicle-fluids/lib/fluid-sources.ts:32` · registro único de fuentes (D-488).
- `apps/backend/src/vehicle-fluids/vehicle-fluids.service.ts:88-182` · `lookup` y `reuseVehicle`.
- `apps/backend/src/vehicle-fluids/providers/motul.provider.ts:165-323` · modelo de proveedor (topes, memo de textos, enfriamiento).
- `apps/backend/src/vehicle-fluids/lib/fluid-profile.types.ts:124` · contrato `FluidsProvider`; `:172` tope de imagen (1 MB).
- `apps/frontend/src/features/vehicleFluids/model/sources.ts:22` y `model/types.ts:11` · registro del front.
- `apps/frontend/src/features/vehicleFluids/lib/providers.ts:41` · uso de `sendsPlate`.

## Flujo de la API de Eni (Olyslager)

1. `GET {API}/auth/authentication/token` con `x-oly-customer` y `x-oly-subscription` → JWT en `text/plain`, válido 24 h.
2. `POST {API}/data` con lo anterior más `Authorization: Bearer <jwt>` y `x-oly-dataset: default`; cuerpo: la consulta `getType` con `id` (entero) y `language: "es"`. Se piden solo los campos que se usan.

## Criterios de aceptación

### Configuración
- [ ] `FLUIDS_ENI_API_URL`, `FLUIDS_ENI_CUSTOMER` y `FLUIDS_ENI_SUBSCRIPTION_KEY` en los 3 compose y en `.env.prod.example` y `.env.instance.example`, vacías. Si falta una, Eni no está disponible y no sale ninguna petición.
- [ ] La clave no aparece en el repositorio, fixtures, logs, errores, docs ni respuestas de la API. **La pone el usuario en su `.env`; ningún agente la extrae de la web de Eni** (D-496).
- [ ] El token se guarda solo en memoria, se renueva antes de caducar y una vez tras un 401.

### Vehículo (D-495)
- [ ] Si el taller tiene perfil guardado de la matrícula en ENI, CASTROL o MOTUL (en ese orden), Eni usa ese vehículo: sin búsqueda por matrícula ni cupo. Consulta con `tenantId` del JWT.
- [ ] Si no lo tiene, el `lookup` de Eni busca la matrícula **en Castrol**, devuelve sus variantes bajo ENI y al elegir una pide el detalle a Eni. Cuenta una sola operación del límite horario y respeta el enfriamiento y los límites de Castrol. La delegación se declara en el registro de fuentes, no con un `if` de Eni en el servicio.
- [ ] Si Castrol no está configurado y no hay perfil reutilizable: `UNAVAILABLE`, sin llamadas.
- [ ] La matrícula **nunca** se envía a Eni u Olyslager (test que lo comprueba sobre todas las peticiones).
- [ ] Eni queda fuera de la cascada (`cascade: false`). Cruce con IADA como Motul (D-482): `MATCH` con vehículo de Castrol, `SKIPPED` si se reutiliza.
- [ ] Tras 403 o 429 de Eni, enfriamiento de 6 h en memoria, sin seguir llamando (como D-492, aquí también para el detalle).

### Datos
- [ ] Capacidad, etiqueta, código y tipo de componente; intervalo como texto («Cambiar cada 15000 km/ 12 meses») del uso de menor `appOrder`.
- [ ] «Consulte el manual de instrucciones» (sin código ni imagen) no es un producto; el componente se conserva si tiene capacidad o intervalo, y se descarta si no tiene nada.
- [ ] Orden de productos: primero los de «todo clima», después por `productAppOrder`; sin los de alto kilometraje si hay otros. Un recomendado y hasta 5 alternativas; la temperatura distinta de «todo clima» va como nota.
- [ ] `productId` = código Eni (`e-1062_…` en `productUrl`, o `(1062)` al final del nombre); el nombre se muestra sin ese sufijo.
- [ ] Respuesta GraphQL con `errors`, sin `type` o con forma inesperada → «fuente no disponible», sin excepción. Topes de tamaño, componentes y textos como en las demás fuentes; todo como texto plano.

### Imágenes
- [ ] El host de `productImage` se documenta en `FLUIDS_IMAGE_HOSTS` (compose y `.env*.example`), con la ruta del cliente si la tiene (D-490).
- [ ] Antes de darlo por bueno, comprobar con 2 o 3 imágenes reales tamaño (≤1 MB, ≤4096 px), formato y redirecciones.

### Front
- [ ] Botón y tarjeta Eni con `assets/eni.png`, ficha del producto (`https://oilproducts.eni.com/media/pdf/download/e-{id}_ESN.pdf`) y buscador oficial (`https://eni-ita.lubricantadvisor.com/es/search/{matrícula}#plate` o sin matrícula si `searchUrl` no la admite).
- [ ] El texto de privacidad de Integraciones dice que al consultar Eni la matrícula puede enviarse a Castrol y a Eni solo llega el identificador del vehículo. Revisar el uso de `sendsPlate` con este caso.
- [ ] Si ya había un enlace externo de Eni entre los de T-0087, no queda duplicado.

## Fuera de alcance

- La búsqueda por matrícula de Eni y cualquier forma de resolver o saltar su captcha.
- Búsqueda por marca y modelo (`search`), consumibles, camiones y motos.
- Castrol e IADA y la licencia general de Olyslager.

## Decisiones ya tomadas

- D-495 (sin vehículo guardado, se busca en Castrol), D-496 (clave: la de la web de Eni, la copia el usuario; va por entorno) y D-497 (el permiso de Eni cubre almacenamiento, imágenes, SaaS y datos de Olyslager).

## Decisiones abiertas

- Ninguna que bloquee. Sin clave en el `.env`, la tarea se programa y prueba con las muestras y la prueba manual queda pendiente.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
```

Manual (con la clave puesta por el usuario): 5502NCV con y sin perfil previo de Castrol; comprobar datos, imagen y ficha frente a la web de Eni.

## Changelog

- `Fluidos: Eni como proveedor de datos (capacidades, productos con imagen e intervalos) a partir del vehículo identificado por Castrol o Motul.`
