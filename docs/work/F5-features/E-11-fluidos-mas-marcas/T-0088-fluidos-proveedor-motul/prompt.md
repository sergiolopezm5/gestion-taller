---
id: T-0088
titulo: Fluidos, proveedor Motul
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
rama: feat/T-0088-fluidos-proveedor-motul
depende_de: [T-0087]
---

# T-0088 · Fluidos, proveedor Motul

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0088`.
¿Por qué esta configuración? Integración externa nueva, migración, HTML de terceros y ordenar el alta de fuentes para las siguientes.

## Objetivo

Motul como fuente de datos igual que Castrol: matrícula → variantes → capacidades y productos, guardados en el taller, con la imagen de los botes y su botón con logo. El usuario afirma tener permiso de Motul (D-475). De paso, dejar el alta de una fuente en un solo sitio por capa para Shell y Eni.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-11-fluidos-mas-marcas/analisis.md` §Motul y `muestras/motul-*` (fixtures).
- `apps/backend/src/vehicle-fluids/lib/fluid-profile.types.ts:2-5` (`FLUID_SOURCES`, `FluidProfileSource`) y `FluidsProvider`; `providers/castrol.provider.ts` (modelo a seguir).
- `apps/backend/src/vehicle-fluids/vehicle-fluids.module.ts:24-38` y `vehicle-fluids.service.ts:72-140` (registro, `providerStatus`, `lookup`, `select`).
- `apps/backend/src/vehicle-fluids/fluids-limiter.service.ts` (D-474), `lib/fetch-json.ts` (plazo y tope de 2 MB, SEC-59), `lib/product.ts`, `fluid-image.service.ts` (`FLUIDS_IMAGE_HOSTS`, D-467).
- `apps/backend/prisma/schema.prisma:2309` (`enum FluidSource`).
- `apps/frontend/src/features/vehicleFluids/model/types.ts:3,137-165`, `lib/providers.ts`, `components/fluids-provider-buttons.tsx`.
- `docker-compose.yml:44-52` (y los otros dos compose y `.env*.example`), `docs/architecture/security.md` (SEC-55, SEC-58 a SEC-61).

## Requisitos / criterios de aceptación

- [ ] Migración **aditiva**: valor `MOTUL` en `FluidSource`; `prisma generate`.
- [ ] `MotulFluidsProvider`: matrícula por `…/oil-advisor/search-license-plate?licensePlate=&locale=es-ES&BU=Spain`; recomendación desde la página `…/es-ES/lubricants/recommendations/{id}` leyendo `__NEXT_DATA__` (formato «flatted»; si se añade una librería, versión fijada y justificada). Todo a texto plano y con los topes actuales.
- [ ] Normaliza a `FluidComponent`: capacidades, producto recomendado y alternativas con `productId` e `imageUrl`, intervalo si viene. Componentes sin producto no rompen el perfil.
- [ ] Si el taller ya tiene para esa matrícula un perfil Castrol, se usa su id de vehículo (son los mismos) **sin gastar la búsqueda por matrícula de Motul**. El id sale de la BD, nunca del cliente (D-418).
- [ ] Límite diario de Motul: un 403 → «fuente no disponible» sin reintentar, y no se vuelve a pedir su búsqueda por matrícula durante un tiempo de enfriamiento.
- [ ] URLs solo por entorno (`FLUIDS_MOTUL_GATEWAY_URL`, `FLUIDS_MOTUL_SITE_URL`; vacías = desactivado) en los tres compose y `.env*.example`. Imágenes: host de Motul (`azupim01.motul.com`) en `FLUIDS_IMAGE_HOSTS`, documentado.
- [ ] Se envía solo la matrícula o el id de vehículo; `User-Agent` genérico; límites de D-419 y D-474; interruptores apagados sin red.
- [ ] Front: fuente `MOTUL` con etiqueta, logo, enlace a su buscador y a la ficha de producto si la hay; texto de privacidad. Añadir una fuente queda en un registro único en el front y otro en el backend.
- [ ] Tests: proveedor con las muestras, «flatted» y HTML rotos, 403, reutilización del id de Castrol, aislamiento entre tenants, interruptores sin `fetch`, imagen de host fuera de lista, botón y resultado en el front.
- [ ] Docs: `node scripts/docs/generate.mjs`; `security.md` (SEC-55 o fila nueva), `deployment-models.md`, `deployment-vps.md` (variables), F-FLUIDS en `features.md`.
- [ ] Changelog: `- AAAA-MM-DD · T-0088 · F-FLUIDS · Nuevo: los fluidos se pueden consultar también en Motul, con la imagen de sus botes.`

## Fuera de alcance

- Shell y Eni (T-0089, T-0090); motos y vehículos pesados; los selectores manuales de Motul.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Confirmar que el permiso por escrito cubre guardar datos, copiar imágenes entre talleres y el uso en SaaS, y si incluye los datos de Olyslager.
- Si Motul bloquea o exige captcha al probar en red real, parar y avisar.

## Plan sugerido por agente

1. **backend**: migración, proveedor, registro, entorno.
2. **frontend**: registro de fuentes, botón, textos.
3. **qa**: tests con muestras.
4. **security**: revisión del diff (SSRF, HTML, imágenes, cupos).

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local con FLUIDS_MOTUL_*: 5502NCV (1 variante) y 1234BCD (4).
```
