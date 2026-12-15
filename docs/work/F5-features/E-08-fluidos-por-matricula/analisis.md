# Fluidos por matrícula (Castrol · TotalEnergies/ELF · IADA): viabilidad y plan para el prompt

## Contexto

En la OT, con la matrícula (de un vehículo dado de alta o temporal, `vehiclePlateText`), el taller quiere saber sin salir de la app qué aceite lleva el vehículo, cuánto cabe y qué refrigerante usa; más adelante, otros líquidos. Los datos están en los buscadores públicos de Castrol, TotalEnergies/ELF e IADA. Se ha analizado cómo funcionan sus peticiones (10 a 14 de diciembre de 2026) para ver si se pueden consultar desde el backend y mostrar el resultado en la OT y en la ficha del vehículo.

**Veredicto: es viable.** Ninguna de las tres webs tiene API pública ni contrato, pero las tres usan internamente peticiones HTTP que responden sin login. Las tres beben de la misma base de datos, **Olyslager**: Castrol lo declara (`serviceProvider: "olyslager-rest"`) e IADA usa los métodos SOAP de Olyslager. Por eso los nombres de vehículo de Castrol e IADA coinciden 1:1.

## Hallazgos por web

### Castrol: JSON, sin login ni captcha en España
Base: `https://www.castrol.com/castrol-global-oil-selector-maps/api/oil-selector-experience-api/api/v1`
Cabeceras: `countryCode: ESP`, `languageCode: SPA`.

| Paso | Petición | Respuesta |
|---|---|---|
| Configuración | `GET /data/countrySettings/currentCountrySetting` | `captchaEnabled:false`, `licensePlateSearchEnabled:true`, expresiones regulares de matrícula ES |
| Matrícula → variantes | `GET /usaLicensePlateSearch?text=5502NCV&stateCode=SA` | `[{id:144886, make:"Audi (EU)", model:"A5, S5, RS 5", type:"A5 50 TDI quattro (210 kW)", yearFrom, yearTo}]` (1–4 variantes; 0,4–2,3 s) |
| Texto → variantes | `GET /quickSearch?text=A4 1.9 TDI` | Igual (para la búsqueda manual) |
| Recomendación | `GET /recommendations?vehicleId=66212` | `components[]`: Motor (código de motor CBZB, capacidad «3,6-3,9 litro», producto recomendado y alternativas, intervalo «30000 km/24 meses»), caja manual (2,2 L), frenos (DOT 4, 24 meses), refrigeración (**tipo Si-OAT**, sin capacidad) |

- Riesgo: el bundle envía `X-Recaptcha-Token` en `makes|models|vehicleSearch|quickSearch|recommendations|usaLicensePlateSearch` si `captchaEnabled` pasa a `true`. Si eso ocurre, la integración deja de funcionar y hay que degradar.

### TotalEnergies/ELF: JSON con token anónimo; el WAF es un riesgo latente
App Next.js en un iframe: `https://lubconsult.totalenergies.com/ELFSPAIN?iframe&configuration=356`. Las peticiones van a `/api/...`.

| Paso | Petición | Respuesta |
|---|---|---|
| Token anónimo | `POST /api/lubadvisor/auth/login?url=https://lubconsult.totalenergies.com/ELFSPAIN` | `access_token` (JWT con `exp`, reutilizable) |
| Matrícula → variantes | `POST /api/lubadvisor/global/vrm?q=1234BCD` con body `{}` y cabeceras `x-api-key: Bearer <token>` y `X-Configuration: 356` | `results[]` con `id:"FawEcAxbo"` y `model:"A4 B5 (8D2) 1.9 TDI 55kW (AFF)"`, con **código de motor y kW** |
| Texto | `GET /api/lubadvisor/global/search?q=...` | Igual |
| Detalle | `GET /api/lubadvisor/global/equipment/{id}?search_type=plate` | `application_type[]`: motor 3,8 L con productos ELF y régimen; caja manual 2,25 L y automática 9,0 L; **refrigerante 7,0 L** con nota «Agua desionizada con 60% anticongelante»; frenos 1,0 L |

- Riesgo: la web enruta `equipment` por **AWS WAF** (token o captcha). Hoy responde sin ese token, pero puede empezar a exigirlo con más volumen.

### IADA: proxy PHP→SOAP que devuelve HTML; no busca por matrícula
`POST https://www.iada.es/apiSoapController_buscador_vehiculo.php` (form-urlencoded, `lang=es`):
- `order=get_categories` devuelve las categorías (comprobado el 2026-12-15: `1` Automóviles, `2` Vehículos comerciales ligeros < 7,5 t, `3` Camiones y autobuses), y `action=GetMakeList&params[CategoryID]=1` las marcas, con ids hexadecimales. Los ids de marca cambian según la categoría (Renault (EU): `2fe1…` en 1 y `5fbe…` en 2). La app usa 1 y 2 (T-0081, D-454).
- `action=GetModelList&params[MakeID]=…` devuelve los modelos y `action=GetTypeList&params[ModelID]=…` los tipos.
- `action=TypeID2Recommendation&params[Type]=…` devuelve un **fragmento HTML**: motor (capacidad 4,5 L y **filtro 0,5 L**), caja, frenos, servodirección y refrigeración (**5 L, «AR GLYCOGEL ORGANICO 50%»**), con productos IADA y su rango de temperatura.
- La matrícula del formulario parece reservada a usuarios con login. En público solo hay selectores.
- **El nombre de Castrol se puede trasladar a IADA**: «Audi (EU)» → «A5, S5, RS 5, F5 (2016-2025)» → «A5 50 TDI quattro (210 kW) (2020-2025)». Desde TotalEnergies los nombres son distintos («A4 B5 (8D2) … 55kW (AFF)»), así que el cruce es aproximado o lo hace el mecánico a mano.

### Qué aporta cada fuente
| Dato | Castrol | TotalEnergies | IADA |
|---|---|---|---|
| Matrícula → vehículo | Sí | Sí (con código de motor) | No |
| Capacidad de aceite de motor | Sí | Sí | Sí, con filtro |
| Aceite e intervalo | Sí, con intervalo | Sí, con régimen | Sí, con temperatura |
| Tipo de refrigerante | Sí (Si-OAT…) | Nota de mezcla | Sí (orgánico 50 %) |
| Capacidad de refrigerante | No | Sí | Sí |
| Caja, frenos y dirección | Sí | Sí | Sí |

## Encaje en el código

- **Precedente que se copia**: `GET /vehicles/plate-lookup` en `apps/backend/src/vehicles/vehicles.service.ts` (`lookupPlate`):
  - Usa un doble interruptor: `TenantSettings.plateLookupAllowed` lo fija el plan y `plateLookupEnabled` lo fija el taller.
  - Si algo falla, devuelve `null` y la app sigue funcionando.
- **Cliente HTTP que se reutiliza**: `apps/backend/src/ai/lib/http.ts` (`fetchWithTimeout`, `redirect:'error'` contra SSRF). Habría que generalizarlo a `common/` para que no lance `AiProviderError`.
- **Interruptores que se amplían**:
  - Plan: `apps/backend/prisma/scripts/set-tenant-features.ts`, que es `pnpm tenant:features`.
  - Contrato de la plataforma: `apps/platform-api/src/contract/dto/enums.ts:30`, que hoy es `['plateLookup','aiEstimation','voiceAi']`.
  - Taller: `apps/frontend/src/features/settings/pages/settings-integraciones-page.tsx`.
- **Pantallas**:
  - OT: `features/workOrders/components/work-order-info-panel.tsx` (sección Vehículo) o `work-order-side-panel.tsx`.
  - Ficha del vehículo: `features/vehicles/pages/vehicle-detail-page.tsx`.
- **Modelo de datos**:
  - `Vehicle` no tiene versión ni kW, y `engineType` es texto libre.
  - Un vehículo temporal de la OT solo tiene `vehiclePlateText`, `vehicleBrandText` y `vehicleModelText`.
  - No hay librería de parseo HTML en el backend. Para IADA se propone `node-html-parser` (ligera y sin dependencias).
- **Reglas que aplican**:
  - Sin URLs en el código: las bases van por entorno (`deployment-models.md` principio 3).
  - Las integraciones son opcionales y se degradan sin romper nada (principio 7).
  - `tenantId` solo del JWT.
  - Siguiente épica **E-08** y siguiente tarea **T-0071**, en `docs/work/F5-features/`.

## Diseño propuesto (lo que se pasará al prompt)

### Flujo (bajo demanda, 2 consultas como mucho, resultado guardado)
1. En la OT o en la ficha del vehículo, el usuario pulsa **«Consultar fluidos»**. La matrícula sale de `Vehicle.plate` o, si el vehículo es temporal, de `vehiclePlateText`, normalizada (sin espacios ni guiones y en mayúsculas).
2. **Fuente principal**: Castrol (matrícula → variantes). **Si Castrol no devuelve variantes o falla, se consulta TotalEnergies.** También hay una acción para forzar la otra fuente.
3. Si hay 1 variante se elige sola. Si hay varias, el mecánico la elige en un diálogo con la marca, el tipo, los kW y los años.
4. Recomendación de la fuente principal y, además, **IADA**:
   - Desde Castrol, IADA se cruza automáticamente por nombre: marca exacta, prefijo de modelo, tipo exacto y años que se solapan.
   - Desde TotalEnergies, o si el cruce no es único, el mecánico ve los selectores de IADA precargados (marca → modelo → tipo) y elige.
5. El resultado se **guarda por matrícula dentro del tenant**, así sirve igual para un vehículo temporal y para uno dado de alta. Las siguientes OT lo muestran sin volver a consultar. El botón «Actualizar» vuelve a consultar.

### Backend: módulo `vehicle-fluids`
- **Proveedores** detrás de una interfaz común:
  - `CastrolFluidsProvider`
  - `TotalEnergiesFluidsProvider`, con el token anónimo en memoria hasta su `exp`
  - `IadaFluidsProvider`, que parsea el HTML a texto en el backend; nunca se renderiza el HTML del proveedor
- **Normalización** a `FluidProfile { source, sourceVehicleId, vehicleLabel, components[] }`:
  - Cada componente: `{ kind: ENGINE_OIL|MANUAL_GEARBOX|AUTO_GEARBOX|COOLANT|BRAKE|POWER_STEERING|AC|GREASE|OTHER, label, capacityText, capacityL?, filterCapacityL?, notes[], interval?, products[{ name, note? }] }`.
- **Prisma, migración aditiva**:
  - `VehicleFluidProfile` (`tenantId`, `plate` normalizada, `source` enum CASTROL|TOTALENERGIES|IADA, `sourceVehicleId`, `vehicleLabel`, `data Json`, `fetchedAt`, `createdById`), con `@@unique([tenantId, plate, source])`.
  - `TenantSettings.fluidsLookupAllowed` (por defecto `false`) y `fluidsLookupEnabled` (por defecto `true`).
- **Endpoints** (`JwtAuthGuard, TenantGuard, RolesGuard`; consultar: ADMIN, RECEPTIONIST, MECHANIC; ver: todos los roles del taller):
  - `GET /vehicle-fluids?plate=` devuelve los perfiles guardados.
  - `POST /vehicle-fluids/lookup {plate, source?}` devuelve las variantes de la fuente principal o de la de respaldo.
  - `POST /vehicle-fluids/select {plate, source, sourceVehicleId}` trae, normaliza y guarda la recomendación e intenta el cruce con IADA. Devuelve el perfil y, si el cruce no es único, los candidatos de IADA.
  - `GET /vehicle-fluids/iada/{makes|models|types}` sirve los selectores manuales y `POST /vehicle-fluids/iada/select {plate, typeId}` guarda la elección.
- **Entorno**: `FLUIDS_CASTROL_BASE_URL`, `FLUIDS_TOTAL_BASE_URL`, `FLUIDS_TOTAL_SITE_URL`, `FLUIDS_TOTAL_CONFIGURATION`, `FLUIDS_IADA_URL`, `FLUIDS_USER_AGENT`. Un proveedor sin URL queda desactivado.
- **Robustez**:
  - Timeout de 8 s, sin redirecciones y validación del JSON con guardas de tipo.
  - Límite de consultas por tenant (p. ej. 30/h) y concurrencia global baja, para no provocar el captcha ni el WAF.
  - Ante 401/403/429 o una respuesta con forma inesperada, se devuelve un estado «fuente no disponible», se registra en el log y la OT no se rompe.

### Frontend
- **Tarjeta «Fluidos y capacidades»**:
  - Va en la OT (sección Vehículo del panel) y en la ficha del vehículo.
  - Estados: vacío con «Consultar fluidos»; consultando; elegir variante (diálogo); elegir tipo de IADA (selectores); resultado; fuente no disponible, con enlace al buscador oficial.
- **Vista del resultado**:
  - Una fila por componente: aceite de motor (capacidad, también la del filtro si la da IADA; producto o viscosidad; intervalo), refrigerante (tipo y capacidad), caja, frenos y dirección.
  - Cada dato lleva una insignia con su fuente y, cuando las fuentes discrepan, se ven las dos.
  - Al pie, la fecha de la consulta y «Actualizar».
- **Ajustes**: el interruptor del taller va en la página de integraciones y solo aparece si el plan lo permite.
- **Normas de la casa**: solo tokens y primitivas del sistema de diseño, claves en `shared/api/query-keys.ts` y peticiones con `httpRequest()`.

### Decisiones que se registran (`docs/decisions/LOG.md`)
- Se usan endpoints no oficiales:
  - Por eso la integración es opcional, va apagada por plan y es tolerante a fallos.
  - En paralelo, se pide acceso oficial (Olyslager, el programa Pro de TotalEnergies o el distribuidor).
- Se envía la matrícula a terceros:
  - Ya ocurre con plate-lookup.
  - No se manda ningún otro dato del cliente.
- Fuente principal Castrol con respaldo de TotalEnergies, más IADA.
- Los datos se guardan por matrícula dentro del tenant.

## Partición en el prompt (épica E-08, `docs/work/F5-features/E-08-fluidos-por-matricula/`)

| Tarea | Agente | Alcance |
|---|---|---|
| T-0071 | backend (+qa) | Módulo `vehicle-fluids` con los proveedores Castrol y TotalEnergies, la normalización, `VehicleFluidProfile` y los interruptores (TenantSettings, `tenant:features`, enum de la plataforma), endpoints lookup/select/get, límite de consultas. Tests con fixtures reales y aislamiento entre tenants |
| T-0072 | backend (+qa) | Proveedor IADA: cascada, parser HTML y cruce automático Castrol→IADA, con cruce aproximado o manual desde TotalEnergies. Endpoints de selectores manuales |
| T-0073 | frontend (+qa) | Tarjeta en la OT y en la ficha del vehículo, diálogo de variantes, selectores de IADA, interruptor en ajustes y estados de degradación |
| Cierre de la épica | security | Revisión de SSRF, del tenant, de los datos enviados a terceros y de la degradación sin red |

Al preparar los prompts, se guardan las muestras reales que se han capturado para los fixtures de los tests: las respuestas de Castrol (`recommendations`, `usaLicensePlateSearch`), TotalEnergies (`vrm`, `equipment`) e IADA (`TypeID2Recommendation`). Ya están en `muestras/` (capturadas el 14-dic-2026; sin tokens).

## Siguiente paso al aprobar

Lanzar `/nuevo-prompt` con este documento como petición. El comando crea la épica E-08 (README con este análisis), los `prompt.md` de T-0071 a T-0073 con modelo, esfuerzo y modo, y las muestras. No se escribe código de producción hasta `/ejecutar T-0071`.

## Verificación (de la épica, al ejecutarla)

- Tests unitarios de cada proveedor con las muestras: normalización, cruce Castrol→IADA y respuestas con forma inesperada, que deben degradar.
- Test de integración: aislamiento entre tenants en `VehicleFluidProfile` e interruptores apagados (sin llamadas de red).
- Prueba manual en local con `docker-compose up` y matrículas reales. Con 5502NCV, Castrol devuelve 1 variante. Con 1234BCD devuelve 4 variantes y TotalEnergies 1. Hay que comprobar la tarjeta en la OT, el diálogo de variantes, IADA y que la segunda OT del mismo vehículo usa lo guardado.
- Con las URLs de entorno vacías, la OT funciona y la tarjeta no aparece.
- `pnpm lint`, `pnpm test` y `pnpm build` en el backend y el frontend. `node scripts/docs/generate.mjs`.
