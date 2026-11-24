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
| SEC-01 | **P0** | `/auth/register` público crea tenant + usuario **SUPERADMIN**, y SUPERADMIN abre `/admin/*` (sin TenantGuard) → cualquiera lista todos los tenants y cambia sus features. **Afecta a producción**. Arreglo: T-0001 (registro desactivado, SUPERADMIN limitado a su taller, plataforma aparte, ADR 0003) | `auth/auth.service.ts:34`, `admin/admin.controller.ts:24` | abierto |
| SEC-02 | **P0** | Sin rate limiting (login/register: fuerza bruta, alta masiva de tenants) | global, nginx | abierto |
| SEC-03 | P1 | Bodies sin validar: auth y time-entries; no hay `ValidationPipe` global ni `forbidNonWhitelisted` | `auth/auth.controller.ts:11,21`, `time-entries.controller.ts:103,128,138`, `main.ts` | abierto |
| SEC-04 | P1 | FK cruzadas entre tenants en **líneas** de documentos (workOrderId/vehicleId/materialId sin verificar) con lectura posterior de datos ajenos | `purchase-requests.service.ts:147,219,256`, `goods-receipts.service.ts:273,552`, `supplier-invoices.service.ts:226,505` | abierto |
| SEC-05 | P1 | JWT no se revalida ni se revoca: usuario borrado/degradado conserva rol hasta 1 día | `auth/jwt.strategy.ts` | abierto |
| SEC-06 | P1 | Producción solo HTTP, sin cabeceras de seguridad ni helmet; CORS siempre admite IPs privadas | `docker/proxy/nginx.prod.conf`, `main.ts` | abierto |
| SEC-07 | P1 | Endpoints de OT/fichajes/dashboard sin `@Roles` (cualquier rol, p.ej. MECHANIC crea/edita OT); el control queda en servicio o no existe | ver flags `cualquier-rol` en `_generated/api-endpoints.md` | revisar caso a caso |
| SEC-08 | P2 | Clave de cifrado de calendario/IA cae a `sha256(JWT_SECRET)` o literal fijo | `calendar-integrations/lib/credential-crypto.service.ts:50` | abierto |
| SEC-09 | P2 | SSRF residual: `baseUrl` IA (solo hostname, sigue redirects); `href` CalDAV seguido con credenciales | `estimations/ai-settings.service.ts:19`, `icloud-caldav.client.ts:172` | abierto |
| SEC-10 | P2 | Matrícula sin `encodeURIComponent` en URL del proveedor; `companyLogoUrl` sin validar URL y expuesto en endpoint público | `vehicles.service.ts:173`, `settings/dto/update-tenant-settings.dto.ts:143` | abierto |
| SEC-11 | P2 | Límite JSON 15 MB global; register devuelve 500 con email duplicado y no es transaccional; seed `admin123` | `main.ts:8`, `auth.service.ts:24` | abierto |
| SEC-12 | P2 | Sin tests de aislamiento entre tenants, guards ni e2e | `test/` | abierto |

Lo que está bien: sin SQL crudo; `updateMany/deleteMany` con tenant; FK de cabeceras validadas en compras, OT, slots, agenda; credenciales externas cifradas AES-256-GCM; sin secretos en git.

## Checklist de revisión (cada cambio backend)

- [ ] Guards + `@Roles` explícitos; flag nuevo en `_generated/api-endpoints.md` justificado.
- [ ] Toda query con `tenantId`; todo id del cliente verificado contra el tenant.
- [ ] DTO con class-validator y `ValidationPipe`; enums/queries validados.
- [ ] Sin datos de otro tenant en `include`; sin secretos ni stack en errores.
- [ ] Llamadas salientes: URL fija o validada, parámetros codificados.
- [ ] Test que demuestre que el tenant B no ve/modifica datos del tenant A.
