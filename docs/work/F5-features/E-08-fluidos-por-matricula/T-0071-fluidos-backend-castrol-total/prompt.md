---
id: T-0071
titulo: Fluidos por matrícula, backend con Castrol y TotalEnergies
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: preparado
creado: 2026-12-14
epica: E-08
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa]
rama: feat/T-0071-fluidos-backend-castrol-total
depende_de: []
---

# T-0071 · Fluidos por matrícula, backend con Castrol y TotalEnergies

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0071`.
¿Por qué esta configuración? Toca schema, integración externa y tenant: modo `plan` y opus para decidir bien la normalización y los fallos.

## Objetivo

Un módulo `vehicle-fluids` en el backend que, dada una matrícula, busca las variantes del vehículo en Castrol (principal) o TotalEnergies (respaldo), trae la recomendación de la variante elegida, la normaliza a un formato común y la guarda por matrícula en el tenant. Opcional, apagado por plan y tolerante a fallos. IADA queda para T-0072.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-08-fluidos-por-matricula/analisis.md`: endpoints, cabeceras, riesgos y diseño. Seguirlo.
- `docs/work/F5-features/E-08-fluidos-por-matricula/muestras/`: respuestas reales; son los fixtures de los tests (`castrol-*`, `totalenergies-*`).
- `apps/backend/src/vehicles/vehicles.service.ts:143` (`lookupPlate`): precedente del doble interruptor (plan + taller) y de la degradación a `null`.
- `apps/backend/src/vehicles/vehicles.controller.ts:37`: guards y roles de `plate-lookup`.
- `apps/backend/prisma/schema.prisma:630`: `plateLookupAllowed` / `plateLookupEnabled` en `TenantSettings`.
- `apps/backend/prisma/scripts/set-tenant-features.ts:22`: `pnpm tenant:features` (añadir `--fluids-lookup on|off`).
- `apps/platform-api/src/contract/dto/enums.ts:30`: `FEATURES` del contrato con la plataforma (añadir `fluidsLookup`; es aditivo).
- `apps/backend/src/settings/dto/update-tenant-settings.dto.ts:163`: el ADMIN del taller activa o desactiva.
- `apps/backend/src/ai/lib/http.ts:16` (`fetchWithTimeout`): `redirect:'error'` contra SSRF. Generalizarlo a `src/common/http/` sin `AiProviderError` y que la IA lo reutilice, sin cambiar su comportamiento.
- `docker-compose.yml:41`, `docker-compose.prod.yml:21`, `docker-compose.instance.yml:25`, `.env.prod.example:33`, `.env.instance.example:61`: sitios donde se declaran las variables de integraciones.

## Requisitos / criterios de aceptación

- [ ] Módulo `apps/backend/src/vehicle-fluids/` con una interfaz de proveedor y dos implementaciones: `CastrolFluidsProvider` y `TotalEnergiesFluidsProvider` (token anónimo en memoria hasta su `exp`, renovado al caducar o ante 401 una sola vez).
- [ ] Normalización a `FluidProfile { source, sourceVehicleId, vehicleLabel, components[] }` con `kind` (`ENGINE_OIL | MANUAL_GEARBOX | AUTO_GEARBOX | COOLANT | BRAKE | POWER_STEERING | AC | GREASE | OTHER`), `label`, `capacityText`, `capacityL?`, `filterCapacityL?`, `notes[]`, `interval?` y `products[{ name, note? }]`. Datos del proveedor como texto plano; nunca HTML.
- [ ] Prisma, migración **aditiva**: `VehicleFluidProfile` (`tenantId`, `plate` normalizada, `source` CASTROL|TOTALENERGIES|IADA, `sourceVehicleId`, `vehicleLabel`, `data Json`, `fetchedAt`, `createdById`) con `@@unique([tenantId, plate, source])` e índice por `tenantId`; y `TenantSettings.fluidsLookupAllowed` (false) y `fluidsLookupEnabled` (true). Después `prisma generate`.
- [ ] Endpoints con `@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` y `@Roles()` explícito, y DTO con class-validator y `ValidationPipe({ transform: true, whitelist: true })`:
  - `GET /vehicle-fluids?plate=` (todos los roles del taller): perfiles guardados.
  - `POST /vehicle-fluids/lookup { plate, source? }` (ADMIN, RECEPTIONIST, MECHANIC): variantes de Castrol; si Castrol da 0 o falla, de TotalEnergies; `source` fuerza una.
  - `POST /vehicle-fluids/select { plate, source, sourceVehicleId }` (mismos roles): trae la recomendación, normaliza y guarda (upsert). El id de variante se acepta solo si salió de una consulta de esa fuente para esa matrícula en los últimos minutos (caché corta en memoria por tenant), no se confía en el cliente.
- [ ] Matrícula normalizada (mayúsculas, sin espacios ni guiones) y validada con una expresión de matrícula española; `tenantId` solo del JWT en toda consulta Prisma.
- [ ] Interruptores: sin `fluidsLookupAllowed` y `fluidsLookupEnabled`, `lookup` y `select` devuelven un estado «desactivado» **sin ninguna llamada de red**; `GET` sigue sirviendo lo ya guardado. `pnpm tenant:features --fluids-lookup on|off` y `fluidsLookup` en `FEATURES`.
- [ ] URLs por entorno (sin URLs en el código): `FLUIDS_CASTROL_BASE_URL`, `FLUIDS_TOTAL_BASE_URL`, `FLUIDS_TOTAL_SITE_URL`, `FLUIDS_TOTAL_CONFIGURATION`, `FLUIDS_USER_AGENT`. Un proveedor sin URL queda desactivado. Declaradas en los tres compose y en los `.env*.example`, vacías por defecto.
- [ ] Robustez: timeout de 8 s, sin redirecciones, respuesta validada con guardas de tipo, límite por tenant (p. ej. 30 consultas por hora) y concurrencia global baja. Ante 401/403/429/5xx, captcha o forma inesperada: estado «fuente no disponible» (código estable para el front), aviso en el log sin datos del cliente, y no se rompe nada.
- [ ] Solo se envía la matrícula al tercero; ningún otro dato del cliente, del vehículo ni del tenant. Cabecera `User-Agent` genérica de `FLUIDS_USER_AGENT`.
- [ ] Tests: cada proveedor con las muestras (normalización de motor, caja, refrigerante, frenos; varias variantes; vacío), respuesta con forma inesperada y captcha → degrada; aislamiento entre tenants en los tres endpoints; interruptores apagados sin `fetch`; límite de consultas; id de variante no verificado → rechazo.
- [ ] Docs: `node scripts/docs/generate.mjs`; fila F-FLUIDS en `docs/product/features.md`; `docs/architecture/security.md` (nueva integración, dato enviado a terceros); `docs/architecture/deployment-models.md` (variables).
- [ ] Changelog: `- 2026-12-14 · T-0071 · F-FLUIDS · Interno: base para consultar los fluidos y capacidades de un vehículo por su matrícula (aún sin pantalla; se activa por plan).`

## Fuera de alcance

- IADA y el cruce entre fuentes (T-0072) y toda la interfaz (T-0073).
- Motos, camiones y maquinaria; solo categorías de turismos y furgonetas ligeras.
- Lanzar consultas automáticamente al crear la OT.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna. Si Castrol exige captcha al probar, parar y avisar.

## Plan sugerido por agente

1. **backend**: schema y migración, `common/http`, proveedores, servicio, controlador, DTO, interruptores, variables de entorno.
2. **qa**: tests con fixtures de `muestras/`, aislamiento entre tenants y límites.

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd ../platform-api && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local (docker-compose up): activar con pnpm tenant:features --fluids-lookup on
# y probar POST /vehicle-fluids/lookup con 5502NCV (1 variante en Castrol) y 1234BCD (4 variantes).
```
