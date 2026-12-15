---
id: T-0074
titulo: Fluidos, revisión de seguridad de la épica
fase: F5-features
tipo: security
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
agentes: [security, backend, qa, security]
rama: chore/T-0074-fluidos-seguridad-epica
depende_de: [T-0071, T-0072, T-0073, T-0081, T-0082, T-0083, T-0084, T-0085]
---

# T-0074 · Fluidos, revisión de seguridad de la épica

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0074`.
T-0071 a T-0073 ya están en `dev`. **Se lanza al final de la épica E-10 (T-0081 a T-0085 en `dev`)**: también revisa el contrato de productos, la categoría de IADA y las imágenes de botes.
¿Por qué esta configuración? Integración externa sin contrato + tenant + datos a terceros: opus/high en modo plan; `security` audita, `backend` corrige, `qa` prueba y `security` vuelve a auditar.

## Objetivo

Revisión de `security` de toda la épica E-08 y corrección de lo que salga. Cada punto de abajo se contesta en el informe con evidencia (`fichero:línea` o test). Los hallazgos quedan en `docs/architecture/security.md`. SEC-55 (alta de la integración, mitigada en T-0071 y T-0072) se **revisa y actualiza**, no se duplica: los hallazgos nuevos empiezan en SEC-56.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-08-fluidos-por-matricula/`: `analisis.md` y los `log.md` de T-0071, T-0072 y T-0073 (contrato real, D-417 a D-434).
- `docs/architecture/security.md`: SEC-55 (esta integración), checklist final, y los precedentes SEC-09, SEC-10, SEC-34 y SEC-38.
- `docs/architecture/deployment-models.md` (variables `FLUIDS_*`, integraciones opcionales).
- Backend (`apps/backend/src/vehicle-fluids/`): `vehicle-fluids.controller.ts` (guards y `@Roles` en las 7 rutas), `vehicle-fluids.service.ts`, `iada.service.ts`, `fluid-profile.store.ts` (todas las queries Prisma), `fluids-limiter.service.ts`, `variant-cache.ts`, `iada-cache.ts`, `lib/fetch-json.ts`, `lib/text.ts`, `lib/iada-html.ts`, `providers/*.provider.ts`, `dto/fluids.dto.ts`.
- `apps/backend/src/common/http/fetch-with-timeout.ts` (`redirect:'error'`) y `apps/backend/src/vehicles/vehicles.service.ts` (`lookupPlate`, precedente del doble interruptor).
- Frontend (`apps/frontend/src/features/vehicleFluids/`): tarjeta, `FluidsResult`, diálogos y constantes de enlaces a buscadores oficiales; `features/settings/pages/settings-integraciones-page.tsx`.
- `apps/backend/prisma/schema.prisma` (`VehicleFluidProfile`, `FluidSource`) y `apps/backend/prisma/seed.ts` (el taller demo con `fluidsLookupAllowed`, D-434).

## Requisitos / criterios de aceptación

Informe de `security` con un veredicto por punto (OK / hallazgo con severidad):

- [ ] **SSRF**: todas las URLs salen de `FLUIDS_*` (sin URL, proveedor desactivado); `redirect:'error'` en todas las llamadas; parámetros codificados (SEC-10); ningún valor del cliente entra en host, ruta ni cabeceras (el `Referer` de IADA es fijo); los ids de selector van validados con `^[A-Za-z0-9]{1,32}$`.
- [ ] **Tenant**: `tenantId` del JWT en toda query de `VehicleFluidProfile`, upsert incluido; `createdById` solo del JWT; test A/B en `GET`, `lookup`, `select` y los cuatro endpoints de IADA; `VariantCache`, `IadaTenantCache` y el limitador llevan `tenantId` en la clave. La relación con `Tenant` no deja perfiles huérfanos (revisar el borrado de un taller).
- [ ] **Ids del cliente**: `sourceVehicleId`, `makeId`, `modelId` y `typeId` solo valen si se sirvieron a ese taller en 15 min (D-418, D-423); `source` e `kind` con enum; matrícula normalizada y validada. Probar el id válido de otro taller, el de otra matrícula y el caducado.
- [ ] **Datos a terceros**: solo matrícula y ids de catálogo; `User-Agent` genérico; nada del taller, cliente, usuario o tenant en URLs ni cabeceras. Dejar escrito en SEC-55 que la matrícula sale a Castrol, TotalEnergies e IADA (RGPD: matrícula como dato personal posible) y qué se informa al taller en el interruptor de Integraciones.
- [ ] **HTML de terceros**: IADA se convierte a texto plano con `node-html-parser` (D-426); no se guarda HTML en `data Json`; topes de longitud y de nº de componentes antes de guardar; al leer un perfil guardado también se limpia (un `data` raro no rompe la tarjeta); el front pinta todo como texto y los enlaces a buscadores llevan `rel="noopener noreferrer"`.
- [ ] **Disponibilidad y abuso**: 30 operaciones por taller y hora y 2 llamadas salientes globales (D-419): comprobar que un taller no puede acaparar las 2 llamadas y dejar sin servicio a los demás (cola, espera máxima, equidad), qué pasa con el cruce de IADA (hasta 15 s y 6 llamadas) y con peticiones en vuelo duplicadas; que un `select` con id no verificado no se pueda usar para agotar el cupo de otro taller (la clave es del propio taller).
- [ ] **Degradación**: 401/403/429/5xx, captcha y forma inesperada → «fuente no disponible» sin excepción; con el interruptor del plan o del taller apagado no hay **ninguna** llamada de red (test con `fetch` espiado, también en `iada/*`); `GET` sirve lo guardado; la OT nunca se bloquea. **Decidir TotalEnergies**: su `equipment` da 403 por WAF desde servidor (SEC-55): mantener el respaldo solo para listar variantes sin poder elegir es engañoso; proponer una de dos (retirarlo del `lookup` mientras no funcione, o dejarlo apagado por defecto con su variable vacía) y, si cambia el comportamiento, preguntar al usuario.
- [ ] **Registros**: los dos `logger.warn` (`vehicle-fluids.service.ts`, `iada.service.ts`) y los errores de `FluidsSourceError` no llevan matrícula, cuerpo de respuesta, token anónimo ni ids del cliente; `FluidsErrorsFilter` no filtra detalles internos.
- [ ] **Roles**: `@Roles()` explícito en las 7 rutas (`GET` también para ADMINISTRATION, el resto ADMIN, RECEPTIONIST, MECHANIC); el interruptor del taller solo lo cambia ADMIN y solo si el plan lo permite (probar con `fluidsLookupAllowed=false`); `GET /vehicle-fluids` no filtra `enabled` de otro tenant.
- [ ] **Entorno y despliegue**: variables `FLUIDS_*` vacías por defecto en los tres compose y los `.env*.example`; el seed con fluidos permitidos no corre al desplegar; sin secretos ni URLs en el código ni en los fixtures (`testing/fixtures/` sin tokens).
- [ ] **Dependencias**: `node-html-parser` (9.0.22, ADR 0011): sin avisos `pnpm audit` relevantes y versión fijada.
- [ ] Hallazgos P0/P1/P2 corregidos en esta tarea, cada uno con su test de regresión (regla 8); los P3 aceptados con motivo y fila `SEC-56…` en `docs/architecture/security.md`; SEC-55 puesta al día con el estado final.
- [ ] Docs: `node scripts/docs/generate.mjs --check`; decisiones nuevas como `D-NNN` (siguiente libre: D-435; confirmar el último en `docs/decisions/LOG.md`).
- [ ] Changelog: `- AAAA-MM-DD · T-0074 · F-FLUIDS · Interno: revisión de seguridad de la consulta de fluidos por matrícula y correcciones.` (fecha de cierre).

- [ ] **Imágenes de botes (E-10, T-0084)**: descarga solo de dominios permitidos por entorno y sin redirecciones; el cliente nunca manda URLs (pide fuente + id y el servidor lo comprueba contra un perfil de su taller); tope de tamaño y de tipo MIME antes y después de `sharp`; `og:image` de IADA solo de `https://www.iada.es/product/<slug>/`; tabla global sin `tenantId` solo con datos públicos de catálogo; endpoint autenticado con caché; sin DoS por descargas repetidas ni por un producto inexistente.

## Fuera de alcance

- Funciones nuevas, cambiar de proveedor o acceso oficial con contrato (pedido en paralelo, D-413).
- Compartir limitador y cachés entre réplicas (Redis): solo se documenta el riesgo.
- Motos, camiones y maquinaria.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- TotalEnergies con `equipment` bloqueado: si `security` propone retirar o apagar esa fuente, confirmar con el usuario antes de cambiar el comportamiento visible.

## Plan sugerido por agente

1. **security**: auditoría de los puntos de arriba, informe con severidades.
2. **backend**: corregir P0/P1/P2.
3. **qa**: tests de regresión de cada corrección y de los puntos sin test (aislamiento, interruptores sin `fetch`, equidad del límite).
4. **security**: segunda pasada, SEC-55 y SEC-56… en `security.md`.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local: pnpm tenant:features --fluids-lookup off (sin red, GET sirve lo guardado) y on (5502NCV, 1234BCD).
```
