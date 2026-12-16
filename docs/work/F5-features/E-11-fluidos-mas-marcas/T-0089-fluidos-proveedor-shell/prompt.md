---
id: T-0089
titulo: Fluidos, proveedor Shell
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
rama: feat/T-0089-fluidos-proveedor-shell
depende_de: [T-0088]
---

# T-0089 · Fluidos, proveedor Shell

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0089`.
¿Por qué esta configuración? Integración externa nueva, migración y un cambio en la validación de SSRF de imágenes (prefijo de ruta en un bucket S3 compartido).

## Objetivo

Shell como fuente de datos (D-476) igual que Castrol y Motul: matrícula → variantes → capacidades y productos con imagen del bote, guardados en el taller, con su botón y logo. De paso, `FLUIDS_IMAGE_HOSTS` admite prefijo de ruta, porque las imágenes de Shell están en `https://s3.amazonaws.com/oats.packshots/…`, un host compartido con todo S3: permitir solo el host abriría cualquier bucket.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-11-fluidos-mas-marcas/analisis.md` §Shell, `muestras/shell-*` (fixtures) y `T-0088-…/log.md`.
- Alta de una fuente (D-488): `apps/backend/src/vehicle-fluids/lib/fluid-sources.ts`, `vehicle-fluids.module.ts` (`FLUIDS_PROVIDER_CLASSES`), `providers/motul.provider.ts` (modelo a seguir), `prisma/schema.prisma` (`enum FluidSource`), `lib/fluid-profile.types.ts`.
- Imágenes: `fluid-image.service.ts` (`imageHosts`, `hostOf`, chequeo previo en `get` y en `download`) y `apps/backend/src/common/http/safe-download.ts` (`parseTarget`, comprobación en cada redirección).
- Límites: `fluids-limiter.service.ts` (D-474), `lib/fetch-json.ts` (SEC-59), `lib/product.ts`.
- Front: `features/vehicleFluids/model/sources.ts`, `model/types.ts`, `components/fluids-provider-buttons.tsx`, `assets/shell.png`, `features/settings/pages/settings-integraciones-page.tsx`.
- `docker-compose.yml` (y los otros dos compose y `.env*.example`), `docs/architecture/security.md` (SEC-55, SEC-58 a SEC-62).

## Requisitos / criterios de aceptación

- [ ] Migración **aditiva**: valor `SHELL` en `FluidSource`; `prisma generate`.
- [ ] `ShellFluidsProvider`: matrícula `GET {FLUIDS_SHELL_BASE_URL}/vrm_search?language=es&vrm_type=spa:vrm:chatham&q=<m>`; detalle `GET {…}/equipment/{id}?language=es`. Sin resultado = 200 con `total_matches:"0"` (no es error). Variante: `@id`, fabricante, modelo, años, combustible.
- [ ] Normaliza a `FluidComponent`: capacidad de `application[].display_capacity` (coma decimal), producto recomendado (`@tier` `t1`) y alternativas con `productId` (`external_id`) e `imageUrl` (recurso `packshot`), ficha técnica (`tds`) si procede e intervalos de `change_intervals`. Aplicaciones sin capacidad o sin producto («Puntos de Engrase») y productos sin packshot no rompen el perfil. Solo se acepta `https` en las URL de imagen (los `msds` son `http` y no se usan). Todo a texto plano y con los topes actuales.
- [ ] Registro: entrada en `FLUID_SOURCE_DEFS` con `cascade: false` (solo a petición) y un `plateSearchesPerTenantDay` prudente; `iadaCross` a decidir con las muestras (lo probable es `PRESELECT`: no usa los nombres de Olyslager). No reutiliza el vehículo de otras fuentes: los ids OATS no son los de Castrol.
- [ ] **Imágenes por prefijo de ruta**: las entradas de `FLUIDS_IMAGE_HOSTS` pueden ser `host` o `host/ruta/`. Con ruta, la URL debe estar bajo ese prefijo (por segmentos, tras normalizar: sin `..`, `%2e`, `//` ni confundir `/oats.packshots-otro/`). Se comprueba en la URL inicial **y en cada redirección** (`safe-download.ts`) y en el chequeo previo del servicio. Las entradas solo host se comportan como hasta ahora. El aviso de host no permitido no filtra la ruta completa.
- [ ] URLs solo por entorno: `FLUIDS_SHELL_BASE_URL` (vacía = desactivado) en los tres compose y `.env*.example`; `s3.amazonaws.com/oats.packshots/` en `FLUIDS_IMAGE_HOSTS`, documentado.
- [ ] Se envía solo la matrícula o el id de variante; `User-Agent` genérico; límites de D-419 y D-474; interruptores apagados sin red.
- [ ] Front: fuente `SHELL` en `FluidProfileSource`, entrada en `FLUID_SOURCE_REGISTRY` y `FLUID_SOURCE_ORDER` (etiqueta, logo con los márgenes blancos recortados, buscador oficial, ficha de producto solo si hay una URL pública fiable, `consultable: true`, `sendsPlate: true`); texto de privacidad con Shell. Petronas no cambia (D-479).
- [ ] Tests: proveedor con `muestras/shell-*` (1 variante, 0 resultados, JSON roto, 5xx y timeout, aplicaciones raras), aislamiento entre tenants, interruptores sin `fetch`, **prefijo de ruta** (dentro, fuera, `..` y codificados, prefijo hermano, redirección a otro prefijo y a otro host, entrada solo host sin regresión), botón y resultado en el front.
- [ ] Docs: `node scripts/docs/generate.mjs`; `security.md` (SEC-55 o fila nueva: host compartido y prefijo de ruta), `deployment-models.md`, `deployment-vps.md` (variables), F-FLUIDS en `features.md`; decisiones y log al cerrar.
- [ ] Changelog: `- 2026-12-16 · T-0089 · F-FLUIDS · Nuevo: los fluidos se pueden consultar también en Shell, con la imagen de sus botes.`

## Fuera de alcance

- Eni (T-0090); Petronas con resultado directo por id OATS (D-489); TotalEnergies, Elf y Gulf por OATS (detalle 403 por WAF); motos y vehículos pesados.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Confirmar que el permiso por escrito de Shell/OATS cubre guardar datos por matrícula, copiar imágenes compartidas entre talleres y el uso en SaaS (como D-481 para Motul).
- `iadaCross` de Shell (`PRESELECT` o `MATCH`) a la vista de las muestras.
- Si Shell bloquea o exige captcha al probar en red real, parar y avisar.

## Plan sugerido por agente

1. **backend**: migración, proveedor, registro, prefijo de ruta en imágenes, entorno.
2. **frontend**: registro de fuentes, botón, logo, textos.
3. **qa**: tests con muestras y del prefijo de ruta.
4. **security**: revisión del diff (SSRF por prefijo y redirección, bucket S3 compartido, JSON de terceros, cupos).

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local con FLUIDS_SHELL_BASE_URL: 5502NCV (1 variante) y 1234BCD (1 variante).
```
