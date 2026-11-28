# Seguridad · modelo y baseline

Dueño: agente `security`. Baseline auditado 2026-11-23 (lectura de código, no pentest). Cada riesgo cerrado se marca aquí con la tarea que lo cerró.

## Modelo multi-tenant (invariantes)

1. `tenantId` sale **solo** del JWT (`@TenantId()`); el cliente nunca lo envía (ni path, ni query, ni body).
2. Toda query Prisma filtra por `tenantId`. Escrituras por id: primero `findFirst({ where: { id, tenantId } })` (helper `prisma/tenant-prisma.ts`), luego `update/delete`. `updateMany/deleteMany` siempre con `tenantId`.
3. **Todo id que llega del cliente** (FK en body/query: `customerId`, `vehicleId`, `workOrderId`, `materialId`, líneas de documentos…) se verifica que pertenece al tenant antes de usarse.
4. `include`/`select` de relaciones no puede devolver datos de otro tenant (consecuencia de 3).
5. Sin `$queryRaw`/`$executeRaw` salvo ADR; si se usa, `tenantId` parametrizado.
6. Controlador nuevo: `@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` + `@Roles(...)` explícito. `RolesGuard` **deja pasar si no hay @Roles** (`common/guards/roles.guard.ts:24`).
7. Autorización en backend; los guards del frontend son solo UX.

El aislamiento es por convención (no hay extensión Prisma que lo fuerce): **cada PR que toca servicios se revisa contra 1–4**.

## Auth

JWT `{sub, tenantId, role}` HS, expira `JWT_EXPIRES_IN` (def. 1d), sin refresh ni revocación; `jwt.strategy.ts` no consulta la BD. bcryptjs coste 10. Pantallas TV: token 192 bits, hash sha256, revocable, 120 req/min por token.

## Riesgos abiertos

| ID | Prio | Riesgo | Dónde | Estado |
|---|---|---|---|---|
| SEC-01 | **P0** | `/auth/register` público creaba un tenant + **SUPERADMIN**, y SUPERADMIN abría `/admin/*` (sin TenantGuard). **Resuelto en T-0001**: register responde 404 salvo `ALLOW_PUBLIC_SIGNUP=true` (solo desarrollo; `PublicSignupGuard` corre antes que el pipe); `/admin/*` eliminado; altas y features por script (`deployment-vps.md` §5.1); SUPERADMIN limitado a su tenant (ADR 0003) | `auth/public-signup.guard.ts` | cerrado (T-0001) |
| SEC-02 | **P0** | Sin rate limiting (login: fuerza bruta; el registro está desactivado desde T-0001) | global, nginx | abierto en la app del taller · **resuelto en la plataforma** (T-0004: rate limit por IP y por cuenta en `/auth/*` y bloqueo con espera creciente) |
| SEC-03 | P1 | Bodies sin validar: time-entries (auth validado en T-0001); no hay `ValidationPipe` global ni `forbidNonWhitelisted` | `time-entries.controller.ts:103,128,138`, `main.ts` | parcial |
| SEC-04 | P1 | FK cruzadas entre tenants en **líneas** de documentos (workOrderId/vehicleId/materialId sin verificar) con lectura posterior de datos ajenos | `purchase-requests.service.ts:147,219,256`, `goods-receipts.service.ts:273,552`, `supplier-invoices.service.ts:226,505` | abierto |
| SEC-05 | P1 | JWT no se revalida ni se revoca: usuario borrado/degradado conserva rol hasta 1 día | `auth/jwt.strategy.ts` | abierto |
| SEC-06 | P1 | Producción solo HTTP, sin cabeceras de seguridad ni helmet; CORS siempre admite IPs privadas | `docker/proxy/nginx.prod.conf`, `main.ts` | abierto |
| SEC-07 | P1 | Endpoints de OT/fichajes/dashboard sin `@Roles` (cualquier rol, p.ej. MECHANIC crea/edita OT); el control queda en servicio o no existe | ver flags `cualquier-rol` en `_generated/api-endpoints.md` | revisar caso a caso |
| SEC-08 | P2 | Clave de cifrado de calendario/IA cae a `sha256(JWT_SECRET)` o literal fijo | `calendar-integrations/lib/credential-crypto.service.ts:50` | abierto |
| SEC-09 | P2 | SSRF residual: `baseUrl` IA (solo hostname, sigue redirects); `href` CalDAV seguido con credenciales | `estimations/ai-settings.service.ts:19`, `icloud-caldav.client.ts:172` | abierto |
| SEC-10 | P2 | Matrícula sin `encodeURIComponent` en URL del proveedor; `companyLogoUrl` sin validar URL y expuesto en endpoint público | `vehicles.service.ts:173`, `settings/dto/update-tenant-settings.dto.ts:143` | abierto |
| SEC-11 | P2 | Límite JSON 15 MB global; seed `admin123`. (Register transaccional y con 409 desde T-0001) | `main.ts:8`, `prisma/seed.ts:8` | parcial |
| SEC-12 | P2 | Sin tests de aislamiento entre tenants, guards ni e2e | `test/` | abierto |
| SEC-13 | P2 | Clave real de `PLATE_LOOKUP_API_KEY` en claro en `docker-compose.yml` (y en el historial de git). **T-0002**: la clave sale del compose y se lee del entorno (`.env` / `.env.prod`); no se reescribe el historial (D-015), se rota la clave | `docker-compose.yml` | cerrado (T-0002) · pendiente: el usuario rota la clave en RapidAPI |
| SEC-14 | P3 | Login: enumeración de emails por tiempo de respuesta (sin bcrypt si el email no existe); el email es único global, así que un SUPERADMIN detecta por 409 emails de otros tenants | `auth/auth.service.ts`, `users/users.service.ts:508` | abierto en la app del taller (detectado en T-0001) · no se repite en la plataforma (T-0004: hash falso y bloqueo también para emails inexistentes) |
| SEC-15 | **P1** | El updater necesita la API de Docker: un `POST /containers/create` sin filtrar equivale a root en el host. P1 hasta tener el proxy de socket propio que inspecciona el cuerpo (solo imágenes `taller-*`/`postgres` por digest, sin privilegios, binds ni namespaces del host); después se revisa la prioridad | `updater` + proxy de socket (ADR 0004 §3, D-038) | diseño (ADR 0004) · lo cierra T-0009a |
| SEC-16 | **P1** | La plataforma comparte el VPS con el SaaS (D-028). Si se compromete el host: datos de todos los talleres SaaS, BD de la plataforma (contactos, secretos TOTP), clave de firma (suspender o cambiar licencias de todas las dedicadas, retener actualizaciones) y token de GHCR. No puede publicar código ni bajar versiones | VPS Arsys (ADR 0004 §5) | abierto · **T-0006 (impacto)**: una sesión OWNER comprometida o la clave de firma pueden cambiar las features de todos los talleres, no solo las de uno · **clave de firma (T-0012)**: fichero `0400` con propietario uid 1000, montado `:ro` solo en `platform-api` y cargada únicamente por la app de contrato (el panel no puede inyectarla); el arranque rechaza cualquier llavero o `kid` `test-only*` (o la pública TEST-ONLY) salvo `PLATFORM_ALLOW_TEST_SIGNING_KEY=1`, que solo fijan los tests y se avisa por stderr; la clave sigue en el mismo host, sin cambio de riesgo · T-0004 da compose, red, volúmenes y secretos propios, pero el daemon de Docker es compartido: el grupo `docker` equivale a root y `docker inspect` muestra los secretos de los dos stacks · mitigación: VPS aparte y rotación de la clave antes de lanzar a clientes (tarea F4 por crear) |
| SEC-17 | P3 | Token de GHCR compartido entre instancias: si se filtra, expone el código de las imágenes (sin datos ni secretos). Cuenta de máquina con solo lectura de `taller-*`, rotable desde la plataforma | ADR 0004 §5 | diseño (ADR 0004) · lo cierra T-0007 |
| SEC-18 | P1 | Activación del SUPERADMIN desde la plataforma: riesgo de toma de cuentas si la plataforma pudiera reescribir credenciales o si el código fuese adivinable. Solo en `PENDING` nunca activados, código ≥ 100 bits, rate limit y respuesta idéntica (D-036) | `platform-agent`, `/activar` | diseño (ADR 0004) · parcial (T-0005): código de activación de 120 bits, solo hash en BD, regenerable solo en `PENDING` sin activar y solo por OWNER con TOTP · falta rate limit y respuesta idéntica en `/activar` · lo cierra T-0008a |
| SEC-19 | P1 | Cadena de CI/releases: un tag o una action comprometidos publicarían código firmado en todos los clientes. Environment `release` con aprobación, ruleset de tags, actions por SHA, 2FA, deploy key de solo lectura (D-037) | GitHub Actions | diseño (ADR 0004) · lo cierra T-0007 |
| SEC-20 | P2 | Lo que envían las instancias es entrada no confiable: XSS o inyección en el panel de la plataforma. Esquema estricto, longitudes máximas, `error` como enum, CSP, nada pintado como HTML | `platform-api`, `platform-web` | parcial (T-0004): CSP estricta en el proxy, nada pintado como HTML, `ValidationPipe` global con `forbidNonWhitelisted` · T-0005: DTOs del panel con longitudes máximas y sin caracteres de control; nombres y textos pintados como texto · **T-0012: completada para `/v1`**: DTOs estrictos (tipos, rangos, longitudes, `error` y `featuresInUse` como enums, semver, arrays acotados), cuerpo ≤ 64 KB, `lastReportedState` reconstruido campo a campo (nunca el cuerpo), errores uniformes sin reflejar valores. Tras la revisión de security: `@IsObject()` en todo campo anidado (un array ya no se cuela como objeto), `ref` y `adoptionId` en uuid minúsculas, solo `application/json` (otro tipo, 415) y códigos de error cerrados. **Estado: completada para `/v1`.** · **T-0013**: el panel pinta todo lo que llega de una instancia (estado reportado, `detail` de alertas, versiones, ids de despliegue, nombres de adoptados, enums desconocidos) como texto con React, sin `dangerouslySetInnerHTML` ni enlaces construidos con esos valores; test de textos hostiles (`<img onerror>`, `<script>`, `javascript:`, bidi y anchura cero) en `platform-web` |
| SEC-21 | P1 | Endpoints internos del updater accesibles a través de nginx. Listener en un puerto aparte no publicado, nginx bloquea `/api/internal/`, token comparado en tiempo constante (D-039) | backend, `nginx.prod.conf` | diseño (ADR 0004) · lo cierra T-0008a |
| SEC-22 | P2 | `server.cjs` (servidor estático del front) muere con una URI malformada (`decodeURIComponent` sin try/catch, p. ej. `/%E0%A4%A`): una petición sin autenticar deja caído el front del taller en producción | `apps/frontend/server.cjs:37` | abierto (detectado en T-0004; corregido solo en la copia de `apps/platform-web`) · hotfix aparte |
| SEC-23 | P3 | El rate limit de `/v1` es en memoria y por IP: depende de ver la IP real del cliente. Con IPv6, userland-proxy de Docker o varias réplicas de la API, la IP puede ser la del proxy (límite compartido) o el contador se reparte | `platform-api` (`/v1`) | abierto (T-0012) · la autenticación de instancia no depende del límite; mitigación: una sola API, IPv4 en el compose (como el panel) y `trust proxy` = 1; si se escala, mover el contador a la BD o al proxy |
| SEC-24 | P3 | `rotate-key` con la respuesta perdida: la instancia no recibe la clave nueva y la actual ya no vale tras 24 h (la anterior sigue 24 h); durante ese margen no hay alerta | `platform-api` (`/v1`) | abierto (T-0012) · recuperación documentada: el OWNER revoca la clave y la instancia se registra de nuevo; mejora futura: alerta si la anterior se usa tras rotar |
| SEC-25 | P3 | Riesgo aceptado (D-075): SUPPORT da de alta con el plan predeterminado sin reauth. Queda auditado y acotado: el predeterminado lo fija el OWNER y cualquier otro plan exige OWNER + TOTP reciente | `platform-api` (altas de dedicada, SaaS y adoptados) | aceptado (T-0006) · **requisito para T-0008a**: aplicar `license: null` sin cambiar nada en la instancia |

Lo que está bien: sin SQL crudo; `updateMany/deleteMany` con tenant; FK de cabeceras validadas en compras, OT, slots, agenda; credenciales externas cifradas AES-256-GCM; sin secretos en git.

## Checklist de revisión (cada cambio backend)

- [ ] Guards + `@Roles` explícitos; flag nuevo en `_generated/api-endpoints.md` justificado.
- [ ] Toda query con `tenantId`; todo id del cliente verificado contra el tenant.
- [ ] DTO con class-validator y `ValidationPipe`; enums/queries validados.
- [ ] Sin datos de otro tenant en `include`; sin secretos ni stack en errores.
- [ ] Llamadas salientes: URL fija o validada, parámetros codificados.
- [ ] Test que demuestre que el tenant B no ve/modifica datos del tenant A.
