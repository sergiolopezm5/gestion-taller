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
| SEC-02 | **P0** | Sin rate limiting (login: fuerza bruta; el registro está desactivado desde T-0001) | global, nginx | abierto |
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
| SEC-14 | P3 | Login: enumeración de emails por tiempo de respuesta (sin bcrypt si el email no existe); el email es único global, así que un SUPERADMIN detecta por 409 emails de otros tenants | `auth/auth.service.ts`, `users/users.service.ts:508` | abierto (detectado en T-0001) |
| SEC-22 | P2 | `server.cjs` (servidor estático del front) muere con una URI malformada (`decodeURIComponent` sin try/catch, p. ej. `/%E0%A4%A`): una petición sin autenticar deja caído el front del taller en producción | `apps/frontend/server.cjs` | cerrado (T-0011, v0.3.3): 400 a URI malformada o con `\0`, ruta acotada a `dist`, test `pnpm test` en `apps/frontend` |

Lo que está bien: sin SQL crudo; `updateMany/deleteMany` con tenant; FK de cabeceras validadas en compras, OT, slots, agenda; credenciales externas cifradas AES-256-GCM; sin secretos en git.

## Checklist de revisión (cada cambio backend)

- [ ] Guards + `@Roles` explícitos; flag nuevo en `_generated/api-endpoints.md` justificado.
- [ ] Toda query con `tenantId`; todo id del cliente verificado contra el tenant.
- [ ] DTO con class-validator y `ValidationPipe`; enums/queries validados.
- [ ] Sin datos de otro tenant en `include`; sin secretos ni stack en errores.
- [ ] Llamadas salientes: URL fija o validada, parámetros codificados.
- [ ] Test que demuestre que el tenant B no ve/modifica datos del tenant A.
