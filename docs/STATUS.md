# Estado del proyecto

> Estado vivo, máximo 60 líneas: lo antiguo pasa a `work/INDEX.md` o se borra. Lo actualiza el cierre de cada tarea. Las decisiones están en `decisions/LOG.md` y los cambios en `/CHANGELOG.md`.

**Actualizado:** 2026-12-12 · **Último tag:** v0.5.0 (2026-12-06, local: falta push y publicar; E-03, E-04, T-0027, T-0029, T-0033) · **Producción:** v0.2.0 publicado el 2026-11-17 (confirmar si ya está v0.4.0) · **Fase actual:** F1-seguridad

## En curso

- Épica E-07 (errores de producción) en curso: T-0056, T-0057, T-0058, T-0059, T-0062 y T-0063 hechas; pendientes T-0060 y T-0061 (lotes, borrador) y T-0064 (sesión larga, preparada). Decisiones: T-0058 en D-373 a D-377; T-0059 en D-378 a D-381
- Épica E-02 (asistente de voz) **hecha** (D-090; T-0017 a T-0025 y T-0020, D-092 a D-183). Pendiente del usuario: prueba con IA real y en móvil (guion F en `work/F5-features/E-02-asistente-voz/T-0020-seguridad-regresion-asistente-voz/log.md`), que exige HTTPS en el VPS (`deployment-vps.md` §10).
- Épica E-03 (citas de día sin hora) **hecha** (D-199 a D-215; T-0030 backend y ADR 0007, T-0031 frontend, T-0032 asistente). Pendiente del usuario: recorrido manual de T-0031 y T-0032 en Docker local y prueba de voz con IA real. Commits y merge de T-0032 en su rama, a cargo del usuario.
- T-0027 (F-VOICE, datos extraídos) **hecha**: a (D-225 a D-230) y b (D-231 a D-236), en `feat/T-0027b-asistente-badges-editables`, sin commit ni merge (usuario).
- Épica E-01 (F-PLATFORM) en pausa tras T-0007: T-0003 a T-0007, T-0012 y T-0013 hechas (spec, ADR 0004, esqueleto, clientes/instancias/talleres, contrato `/v1`, panel, planes y licencia firmada, cadena de releases). Siguiente: T-0014 (límites y caducidad, borrador). T-0015 (catálogo de versiones) ya tiene sus dependencias; T-0016 (scripts de tenant en imagen), nueva, borrador
- Épica E-04 (PWA por taller) **hecha** (T-0034 a T-0039; D-237 a D-308; ADR 0008). T-0039: `security` APTO (SEC-36 a SEC-45). Pendiente del usuario: la prueba en dispositivos (guion en `work/F5-features/E-04-pwa-por-taller/T-0039-seguridad-dispositivos-pwa/log.md`), que no se hizo antes de cerrar. Fuera de la épica: `/schedule` con `?date=` y el resultado del WebAPK en LAN (`deployment-vps.md` §10.6)

## Siguiente (por orden)

00. Usuario: empujar `main`, `dev` y el tag `v0.5.0`, lanzar `release.yml` y desplegar (con backup). Después, E-05 (T-0040 y T-0041 primero; T-0042 es el P0 SEC-02, aceptado solo para v0.5.0, D-309)
0. E-07 (errores vistos en producción, en curso; D-357 a D-381): T-0056, T-0057, T-0058, T-0059, T-0062 y T-0063 hechas. T-0059 (lote 1, formularios del taller diario, D-380 y D-381) hecha en `feat/T-0059-formularios-lote-1`, sin commit: pendiente tu prueba manual y el commit. Siguiente: afinar T-0060 (lote 2, el de más backend) con `/nuevo-prompt T-0060`, luego T-0061; T-0064 (sesión larga, preparada) detrás de T-0046. Pendiente del usuario: T-0062 sin prueba con IA real y T-0063 sin prueba manual
0a. E-06 (detalle de OT, F2-ui) **hecha** con T-0055 (vista «Trabajos», totales y «General de la OT»; D-346 a D-356; T-0049 a T-0055). Pendiente del usuario: probar en iPhone el teclado del EntityPicker y el arrastre del diálogo de reordenar. Commit y merge de T-0055 pendientes. Preguntas abiertas: ninguna. Riesgos en `work/F2-ui/E-06-detalle-ot/T-0055-vista-trabajo-ot/log.md`
0. Usuario: desplegar v0.4.1 y probar en iPhone (Chrome) el aviso y el panel (pendiente de T-0028)
0b. T-0029 en `dev` (publicar con la próxima versión). Riesgo: marca fuera de `CAR_BRANDS` (p. ej. Lancia) se pierde sin aviso (`estimations/lib/job-text.ts`)
0c. Usuario: recorrido manual de E-03 en Docker local (calendario, jornada, TV y asistente con voz)
1. Usuario: activar TLS en el VPS (`deployment-vps.md` §10, staging y redirect off primero) y probar el asistente en móvil y con IA real (guion F de T-0020). E-02 cerrada en código
2a. Después, E-01: T-0014 (borrador, afinar con `/nuevo-prompt T-0014`), T-0015 (catálogo, dependencias hechas) y T-0008a (agente). T-0008 a T-0010 en borrador hasta su turno. T-0016 antes de pasar el VPS a imágenes
2b. Pendientes de T-0013 (menores, `work/F4-lanzamiento/E-01-plataforma/T-0013-panel-contrato-v1/log.md`): tests del badge de `/instancias`, cancelar TOTP en rotar/revocar, errores de asignar/resolver
2c. Bug fuera de E-02 (P2, borrador): T-0026, RECEPTIONIST y ADMINISTRATION no leen clientes ni vehículos (`/nuevo-prompt T-0026`).
2d. Propuestas de backend para E-02 (sin carpeta; `/nuevo-prompt` cuando toque): buscador de citas para el asistente (`appointmentId` sin candidatas) y `lookup` de artículos del inventario para el asistente (R y AD, hoy «pendiente de pedir»).
2e. T-0027 hecha y mergeada en `dev` (a y b; publicar con la próxima versión). Riesgos: sin prueba en iPhone del dictado sin `onend` (tope de 2,5 s); tras «Listo», una duda nueva no se abre sola (`work/F5-features/T-0027-asistente-datos-extraidos/log.md`)
2f. Bug previo a T-0027 (P2, sin carpeta; `/nuevo-prompt` cuando toque): un número suelto de 4 cifras («Peugeot 308 de 2015») se toma como `digitsHint` y bloquea ADD_MATERIAL aunque haya OT de contexto
2g. E-04 cerrada. Usuario: probar la matriz de dispositivos de T-0039 en `https://<IP>` (cada ✘ → `/nuevo-prompt`). Tareas por crear con `/nuevo-prompt`: subir Node 20 → 22/24 LTS por digest (SEC-45, D-307, P2) y dependencias (Nest 11 / express 5 para los 4 moderados y quitar los overrides de D-299; `react-router` ≥ 7.18.3, D-305). Deuda: precache de 2,75 MB (D-281), limitadores en memoria por proceso, prettier en `work-slots` y `shop-day`, `GET /me` duplicado (`me.controller.ts`)
3. Tarea F4 fuera de E-01 por crear: mudar la plataforma a un VPS aparte y rotar su clave antes de lanzar a clientes (SEC-16, D-028)
4. SEC-02 rate limiting · SEC-03 ValidationPipe global · infraestructura de tests de integración
5. Deuda de lint: el script `lint` del backend lleva `--fix` y reescribe ~130 ficheros ajenos (T-0028 los revirtió; propuesta: `chore` que separe `lint` y `lint:fix`); `pnpm lint` ya falla antes de T-0007 (17 errores); `capacity.service.spec` depende de la fecha; suites customers, vehicles y tenant-isolation fallan en `main` (ajenas a E-02); arreglar también los errores preexistentes del frontend (13, react-hooks/set-state-in-effect)

## Bloqueos y decisiones pendientes del usuario

- Antes de desplegar T-0051: comprobar con SQL si hay OT facturadas que aún ocupan estantería (`WorkOrderStagingAssignment` con `releasedAt IS NULL` y OT con `invoicedAt IS NOT NULL`) (`work/F2-ui/E-06-detalle-ot/T-0051-ot-facturada-bloqueo-total/log.md`)
- Pasos manuales de `architecture/release-chain.md` antes de la primera release por imágenes (runner `taller-release`, clave cosign y copia offline, GHCR y cuenta de máquina, `cosign.pub` en repo y VPS). Sin ellos `release.yml` no corre; SEC-17 y SEC-19 siguen abiertos
- Confirmar D-035 (exportación de talleres dados de baja por volcado SQL; la puso el orquestador, sin confirmar) (`decisions/LOG.md`)
- Rotar la clave de RapidAPI y ponerla en `.env.prod` del VPS antes de desplegar v0.3.2 (`work/F1-seguridad/T-0002-clave-matricula-fuera-del-compose/log.md`)
- Producción: confirmar con SQL que no hubo registros ajenos antes de v0.3.1 (`work/F1-seguridad/T-0001-registro-superadmin/log.md`)
- Antes de desplegar la plataforma: generar la clave de firma de producción, añadirla a `contracts/platform/keyring.json` y crear el DNS del host público. Sin esto no arranca (`deployment-vps.md` §11.2b, T-0012)
- Contradicción sin resolver: `architecture/deployment-models.md` (dedicada sin licencia válida = solo lectura, D-018/D-042) frente a D-077 (`license: null` no cambia nada) (`decisions/LOG.md`)

## Salud (baseline 2026-11-23)

| Área | Estado |
|---|---|
| Seguridad | 1 P0 (SEC-02), 5 P1 abiertos (SEC-06 parcial, T-0021); SEC-09 P2 abierta (previa a E-02, decidir en `/release-check`); SEC-15…21 de diseño sin implementar salvo SEC-20; E-04 cerrada con SEC-36 a SEC-44 cerradas o aceptadas y SEC-45 (Node 20, P2) abierta; E-02 cerrada con SEC-26 a SEC-35 cerradas o aceptadas (`architecture/security.md`) |
| Tests back | T-0063: calendar-integrations 3 suites / 17 ✅ (7 nuevos); suite completa 3195 ✅ con los 21 fallos previos; T-0062: estimations + assistant 55 suites / 2098 ✅; T-0054: suite completa 3156 ✅ con los 21 fallos previos (customers ×2, vehicles ×2, capacity, tenant-isolation), ~85 tests nuevos; backfill verificado en BD desechable; T-0051: suites tocadas (inspecciones, stopEntry, estanterías, solicitudes, startSlot/autoPlace, invoice) y suite completa 3066 ✅ con los 21 fallos previos; T-0039: suites de E-04 + `common` 94/2.548 ✅, suite completa 21 fallos previos; T-0037: `src/push` 11 suites/224 ✅; push + assistant, work-slots, shop-day, work-order-services 78 suites/2.307 ✅; T-0036: settings + scripts-cli 10 suites/177 ✅ (21 fallos ajenos, idénticos en dev); T-0035: settings + display-screens 10 suites/137 ✅; T-0027a: `assistant`, `ai`, `estimations` 2083 ✅; T-0033: `work-orders` y `dashboard` 104 ✅; suite completa: 6 suites / 21 tests en rojo ya en `dev` (también tras T-0037) (customers ×2, vehicles ×2, capacity por fecha, security/tenant-isolation), ajenos a E-04 |
| Tests front | Vitest 813 (T-0059, +131: 15 tests nuevos y 5 ampliados de formularios); Vitest 682 (T-0058, +81: focus-first-error, zod-es, server-errors, formularios piloto); Vitest 601 (T-0063, +8: primer test de calendarIntegrations; node:test 7 ✅); Vitest 593 (T-0057, +9: visitas, título, char-count, time-input); Vitest 584 (T-0056, +25: jwt, http-client, auth-store); Vitest 566 (T-0055, +107: work-tab, part-editor, entity-picker); Vitest 459 (T-0054, +15); Vitest 444 (T-0053, +48); Vitest 396 (T-0052, +23); Vitest 373 (T-0051, +6) y node:test 7 (T-0050, jsdom por fichero: `responsive-modal`, `adaptive-drawer`); Vitest 310 (T-0039); Vitest 211 (T-0036); Vitest 143 (T-0035, `app-branding`; T-0027b y T-0033); platform-web: 113 (T-0006); `server.cjs` node:test 3 (T-0011) |
| CI | solo `release.yml` (T-0007, manual, runner self-hosted): sin probar contra GitHub real; no hay CI por push ni PR |
| Deuda UI | 298 colores de paleta en features (T-0055; 326 en T-0053), 31 tablas nativas, 7 ficheros >600 líneas (`architecture/design-system.md`) |
| Flags API | 25 (`_generated/api-endpoints.md`) |
## Últimas entregas
- 2026-12-12 (refactor, F-CFG/E-07) · T-0059 · Formularios del taller diario (OT, vehículos, agenda, recepción, fichajes, visitas) con error por campo, contador y foco al primero que falla; límites de texto en 16 DTO (D-380). Verificado: back build ✅ y 3326 tests con 21 fallos previos; spec de límites 103 ✅; front build ✅, Vitest 813 ✅; generate --check ✅; Docker local ✅ (400 por campo). Sin E2E en navegador real. Log en `work/F4-lanzamiento/E-07-errores-produccion/T-0059-formularios-lote-1/log.md`
- 2026-12-12 (refactor, F-CFG/E-07) · T-0058 · Formularios: RHF + zod, error por campo al salir del campo, foco y scroll al primero que falla, banner arriba del modal; el backend devuelve `errors[]` en español con `createValidationPipe()` (ADR 0009). Pilotos: cita, cliente, login. Verificado: back build ✅ y 21 fallos previos; front build ✅, Vitest 682 ✅, server 7/7; generate --check ✅; Docker local ✅; prueba manual aprobada. IDs D-370 a D-374 colisionan con T-0063: pendiente renumerar. Log en `work/F4-lanzamiento/E-07-errores-produccion/T-0058-base-formularios/log.md`
- 2026-12-12 (feat, F-CAL/E-07) · T-0063 · Importar calendario: casilla por evento que decide qué entra; ya importados, movidos y repetidos del fichero no se reimportan; posibles duplicados de citas o eventos manuales salen desmarcados con aviso. Verificado: back 17 tests ✅ (7 nuevos), suite completa con 21 fallos previos; front Vitest 601 ✅; build front y back ✅; generate --check ✅. Prueba manual pendiente. D-370 a D-372. Log en `work/F4-lanzamiento/E-07-errores-produccion/T-0063-ics-seleccion-duplicados/log.md`

