---
id: T-0084
titulo: Fluidos, imágenes de botes en el backend
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: preparado
creado: 2026-12-15
epica: E-10
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security]
rama: feat/T-0084-fluidos-imagenes-botes-backend
depende_de: [T-0081]
---

# T-0084 · Fluidos, imágenes de botes en el backend

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0084`.
¿Por qué esta configuración? Descarga de ficheros de terceros en el servidor (SSRF, tamaño, decodificación de imágenes) y una tabla sin `tenantId`: modo plan, opus y revisión de `security` al final.

## Objetivo

Que el backend sirva la imagen del bote de cada aceite de motor guardado en un perfil, descargándola de la fuente **una sola vez para toda la instancia** (todos los talleres del SaaS; en una instalación dedicada, esa instalación) y reutilizándola después (D-452). El cliente nunca manda URLs: pide una imagen por fuente, producto y matrícula, y el servidor comprueba que ese producto está en un perfil guardado de **su** taller.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y los `log.md` de T-0081 (D-453, D-454; condición de SEC-55: `imageUrl` sin límite de host) y T-0083.
- `apps/backend/src/vehicle-fluids/lib/product.ts` (`safeImageUrl`, `iadaProductSlug`, `safeProductId`) y `lib/fluid-profile.types.ts` (`FluidProduct { productId, role, imageUrl }`, `FluidProfileData` v:2, `FLUIDS_LIMITS`).
- `apps/backend/src/vehicle-fluids/fluid-profile.store.ts:81` (`toSaved`: hoy devuelve los productos tal cual al cliente, `imageUrl` incluida) y `vehicle-fluids.controller.ts` (roles `READ_ROLES`/`CONSULT_ROLES`, `FluidsErrorsFilter`).
- `apps/backend/src/vehicle-fluids/lib/fetch-json.ts` (`fetchBody`: 8 s, sin redirecciones, tope de 2 M caracteres; hace falta uno para binarios con tope de bytes) y `apps/backend/src/common/http/fetch-with-timeout.ts` (`redirect:'error'`).
- `apps/backend/src/vehicle-fluids/fluids-limiter.service.ts` (concurrencia global de 2 y límite por taller) y `lib/iada-html.ts` (`node-html-parser`, D-426).
- `apps/backend/src/settings/lib/logo.ts` y `lib/sharp.ts` (patrón de E-04: firma por bytes, `metadata()` antes de decodificar, tope de píxeles, lista blanca de cargadores PNG/JPEG/WebP; `sharp.block(...)` es global del proceso, así que quien lo use debe cargar esa configuración) y `settings/public-pwa.controller.ts` (ETag, `Cache-Control`, `nosniff`).
- `apps/backend/prisma/schema.prisma:2316` (`VehicleFluidProfile`, `enum FluidSource`) y `docs/architecture/security.md` (SEC-55 y SEC-36 como precedentes).
- Compose y entornos: `docker-compose.yml:44-50`, `docker-compose.prod.yml`, `docker-compose.instance.yml`, `.env.prod.example`, `.env.instance.example`.

## Requisitos / criterios de aceptación

- [ ] **Tabla global** `FluidProductImage` (migración **aditiva**, después `prisma generate`): `id`, `source FluidSource`, `productId`, `status` (`OK` | `MISSING`), `contentType`, `data Bytes?`, `width`, `height`, `byteSize`, `etag`, `fetchedAt`, `@@unique([source, productId])`. **Sin `tenantId`** (excepción razonada a la regla de tenant: solo datos públicos de catálogo; D-452). Siempre `select` explícito: los `Bytes` solo se leen en el endpoint del fichero. `MISSING` es caché negativa (la fuente no tiene imagen o falló la validación) y se reintenta pasados 7 días, para que un producto sin imagen no cause descargas en bucle.
- [ ] **Endpoint** `GET /vehicle-fluids/images/:source/:productId?plate=` con `@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` y `@Roles()` explícito (los mismos que la lectura de perfiles), DTO con class-validator (`source` del enum, `productId` con `safeProductId`, matrícula con `IsFluidPlate`) y `ValidationPipe({ transform: true, whitelist: true })`. Devuelve el WebP con `Content-Type: image/webp`, `X-Content-Type-Options: nosniff`, `ETag` (con `If-None-Match` → 304) y `Cache-Control: private, max-age=86400`.
- [ ] **Autorización por perfil del taller**: con `tenantId` del JWT se lee el perfil `(tenantId, plate, source)` y solo se sirve si contiene un producto con ese `productId` **en un componente `ENGINE_OIL`** (por ahora solo aceites de motor). Producto de otro taller, de otra matrícula, de otro tipo de fluido o inexistente → 404 con código estable, sin revelar si existe en la tabla global. La URL de origen sale **del perfil guardado en el servidor**, nunca de la petición.
- [ ] **Origen de la imagen**: Castrol y TotalEnergies, la `imageUrl` del producto guardado. IADA no la trae: se pide `FLUIDS_IADA_SITE_URL` + `/product/<slug>/` (slug validado con la misma expresión que `iadaProductSlug`) y se lee `og:image` con `node-html-parser` (`meta[property="og:image"]`); se valida con `safeImageUrl`. Comprobado el 2026-12-15 con `techplus-0w30-fully-synthetic`.
- [ ] **Descarga segura**: solo si el host de la imagen está en `FLUIDS_IMAGE_HOSTS` (lista separada por comas de nombres exactos, sin comodines; vacía = imágenes desactivadas, sin ninguna llamada de red); `https:` en el puerto por defecto; sin redirecciones; antes de pedir se resuelve el DNS y se rechazan IP privadas, de bucle, enlace local y reservadas (IPv4 e IPv6; helper nuevo en `common/http/`, el `isPrivateHost` de `ai-settings.service.ts` solo mira la cadena y no se reutiliza tal cual); `User-Agent` de `FLUIDS_USER_AGENT` y **ninguna cabecera con datos del taller**; timeout de 8 s; cuerpo leído en *streaming* con tope de **1 MB** (se aborta al pasarlo, no después); `Content-Type` y firma por bytes deben coincidir en PNG, JPEG o WebP.
- [ ] **Procesado con `sharp`**: `metadata()` antes de decodificar; lado entre 64 y 4096 px y tope de píxeles; se reduce a un máximo de 512 px de lado, se convierte a WebP, se quitan metadatos y se guarda. Cualquier fallo de `sharp` o de validación → `MISSING` y 404 genérico, sin mensajes internos. La configuración de cargadores de `sharp` debe quedar cargada también en este camino (extraer el helper a un sitio común sin cambiar el comportamiento del logo, o importarlo explícitamente).
- [ ] **Límites**: la descarga usa la concurrencia global del limitador de fluidos; descargas nuevas por taller y hora limitadas (`FLUIDS_LIMITS.IMAGES_PER_TENANT_HOUR`, p. ej. 60; servir lo ya guardado no cuenta); dos peticiones simultáneas del mismo producto comparten una sola descarga (deduplicación en vuelo, a nivel de proceso); sin cupo → 429 con el código y la cabecera `Retry-After` de la excepción de fluidos existente.
- [ ] **Interruptores**: con el plan o el taller apagados (`fluidsLookupAllowed` / `fluidsLookupEnabled`) **no se descarga nada**; lo ya guardado en la tabla global se sigue sirviendo a quien tenga el perfil. Con `FLUIDS_IMAGE_HOSTS` vacío: no hay descargas y el endpoint responde 404 para lo no guardado.
- [ ] **Lo que ve el cliente**: `GET /vehicle-fluids` deja de devolver `imageUrl` (se quita en `toSaved`, la guardada en BD no cambia) y añade a cada producto de aceite de motor `imageAvailable: boolean` (hay `imageUrl`, o es IADA con `productId`), para que el front pida solo lo que puede existir. Los perfiles guardados antes de T-0081 no tienen ids: no hay imagen hasta «Actualizar».
- [ ] **Entorno**: `FLUIDS_IMAGE_HOSTS` y `FLUIDS_IADA_SITE_URL` (vacías por defecto, sin URLs en el código) declaradas en los tres compose y los `.env*.example`; documentadas en `docs/architecture/deployment-models.md` con los hosts que se esperan (Castrol, TotalEnergies/CDN de imágenes e IADA, a rellenar al probar en red real).
- [ ] **Tests** (con `fetch` simulado y fixtures de bytes; sin red): host fuera de la lista, DNS a IP privada, redirección, cuerpo por encima de 1 MB (se aborta), firma que no casa con el tipo, SVG o HTML disfrazados, imagen enorme o corrupta, `og:image` ausente o de otro host, caché negativa y su reintento a los 7 días, deduplicación en vuelo (una sola descarga), reutilización entre dos talleres (la segunda petición no sale a la red), producto de otro taller o matrícula → 404, producto que no es `ENGINE_OIL` → 404, roles, interruptores apagados sin `fetch`, `FLUIDS_IMAGE_HOSTS` vacío, 304 por ETag, límite por taller, `imageUrl` ausente en la respuesta de `GET /vehicle-fluids`.
- [ ] **Seguridad** (`security` al final): SSRF y rebinding de DNS (entre la resolución y `fetch` puede cambiar; riesgo residual acotado por la lista exacta de hosts, a anotar), bombas de descompresión, DoS por descargas, tabla global sin fuga entre talleres, contenido servido (tipo y `nosniff`).
- [ ] Docs: `node scripts/docs/generate.mjs`; `docs/architecture/security.md` (SEC-55 puesta al día: condición de T-0081 cerrada; nueva fila para la descarga de imágenes y la excepción de tenant) y `docs/product/features.md` (F-FLUIDS).
- [ ] Changelog: `- AAAA-MM-DD · T-0084 · F-FLUIDS · Interno: el servidor guarda la imagen de los botes de aceite de motor, una vez para todos los talleres (aún sin pantalla).`

## Fuera de alcance

- Mostrar las imágenes (T-0085); ese front pedirá el endpoint autenticado como binario y lo pintará con una URL de objeto.
- Imágenes de otros fluidos (refrigerante, caja…), y cruzar o reutilizar imágenes entre fuentes por nombre (D-452).
- Compartir caché de descargas en vuelo entre réplicas.
- Derechos de uso de las imágenes: se usan como catálogo para identificar el bote; el usuario decide si pide permiso junto con el acceso oficial (pregunta abierta de E-10).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna. Si al probar en red real alguna fuente exige cabeceras especiales o bloquea la descarga (WAF), parar y avisar: el endpoint degrada a 404 y no se improvisa.

## Plan sugerido por agente

1. **backend**: migración y modelo, helper de DNS público y descarga con tope, procesado con `sharp`, servicio y endpoint, límites y deduplicación, `toSaved` sin `imageUrl`, variables de entorno.
2. **qa**: tests de los puntos anteriores con bytes y fetch simulados.
3. **security**: revisión del diff (SSRF, DNS, decodificación, tabla global, cabeceras).

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local con FLUIDS_IMAGE_HOSTS y FLUIDS_IADA_SITE_URL: consultar 5502NCV (Castrol), pedir
# GET /vehicle-fluids/images/CASTROL/<productId>?plate=5502NCV y ver un WebP ≤ 512 px;
# repetir con otro taller (misma imagen sin salir a la red); y con un producto de IADA (og:image).
```
