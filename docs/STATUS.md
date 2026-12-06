# Estado del proyecto

> Estado vivo, máximo 60 líneas: lo antiguo pasa a `work/INDEX.md` o se borra. Lo actualiza el cierre de cada tarea. Las decisiones están en `decisions/LOG.md` y los cambios en `/CHANGELOG.md`.

**Actualizado:** 2026-12-06 · **Último tag:** v0.4.1 (hotfix T-0028, mergeado en `main` y `dev`) · **Producción:** v0.2.0 publicado el 2026-11-17 (confirmar si ya está v0.4.0) · **Fase actual:** F1-seguridad

## En curso

- Épica E-02 (asistente de voz) **hecha** (D-090; T-0017 a T-0025 y T-0020, D-092 a D-183). Pendiente del usuario: prueba con IA real y en móvil (guion F en `work/F5-features/E-02-asistente-voz/T-0020-seguridad-regresion-asistente-voz/log.md`), que exige HTTPS en el VPS (`deployment-vps.md` §10).
- Épica E-03 (citas de día sin hora) **hecha** (D-199 a D-215; T-0030 backend y ADR 0007, T-0031 frontend, T-0032 asistente). Pendiente del usuario: recorrido manual de T-0031 y T-0032 en Docker local y prueba de voz con IA real. Commits y merge de T-0032 en su rama, a cargo del usuario.
- T-0027 (F-VOICE, datos extraídos) **hecha**: a (D-225 a D-230) y b (D-231 a D-236), en `feat/T-0027b-asistente-badges-editables`, sin commit ni merge (usuario).
- Épica E-01 (F-PLATFORM) en pausa tras T-0007: T-0003 a T-0007, T-0012 y T-0013 hechas (spec, ADR 0004, esqueleto, clientes/instancias/talleres, contrato `/v1`, panel, planes y licencia firmada, cadena de releases). Siguiente: T-0014 (límites y caducidad, borrador). T-0015 (catálogo de versiones) ya tiene sus dependencias; T-0016 (scripts de tenant en imagen), nueva, borrador
- Épica E-04 (PWA por taller) en curso: T-0034 a T-0038 **hechas** (diseño, logo, PWA instalable, push backend D-285 a D-293 y push frontend D-294 a D-298; ADR 0008). Commits y merges de T-0036 a T-0038 pendientes del usuario. Pendiente: T-0039 (seguridad y dispositivos, borrador: afinar con `/nuevo-prompt T-0039`). Pendiente de E-04 fuera de la épica: `/schedule` con `?date=`; WebAPK en LAN sin salida (`work/F5-features/E-04-pwa-por-taller/spec.md` §13)

## Siguiente (por orden)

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
2g. Épica E-04: T-0034 a T-0038 hechas. **Siguiente: T-0039 · Seguridad, regresión y dispositivos** (borrador: afinar con `/nuevo-prompt T-0039`, luego ejecutar; requiere prueba del usuario en Android e iPhone con avisos reales, `WEB_PUSH_*` con `pnpm push:vapid-keys`). Deuda de T-0038: en dev (`:8080`, sin SW) la sección de avisos no sirve para probar; la ruta de vuelta tras login sobrevive a una caducidad de sesión en la misma pestaña. Deuda de T-0037: prettier en `work-slots` y `shop-day` (desde antes), limitadores en memoria por proceso, Node ≥ 22.21 con `NODE_USE_ENV_PROXY`. Deuda de T-0036: precache de 2,75 MB (dividir el bundle, D-281). Deuda de T-0035: tope de cola y por tenant del semáforo de `sharp` (SEC-36) y LRU del logo de la TV (SEC-37). Pendiente: `GET /me` duplicado (`me.controller.ts`).
3. Tarea F4 fuera de E-01 por crear: mudar la plataforma a un VPS aparte y rotar su clave antes de lanzar a clientes (SEC-16, D-028)
4. SEC-02 rate limiting · SEC-03 ValidationPipe global · infraestructura de tests de integración
5. Deuda de lint: el script `lint` del backend lleva `--fix` y reescribe ~130 ficheros ajenos (T-0028 los revirtió; propuesta: `chore` que separe `lint` y `lint:fix`); `pnpm lint` ya falla antes de T-0007 (17 errores); `capacity.service.spec` depende de la fecha; suites customers, vehicles y tenant-isolation fallan en `main` (ajenas a E-02); arreglar también los errores preexistentes del frontend (16, react-hooks/set-state-in-effect)

## Bloqueos y decisiones pendientes del usuario

- Pasos manuales de `architecture/release-chain.md` antes de la primera release por imágenes (runner `taller-release`, clave cosign y copia offline, GHCR y cuenta de máquina, `cosign.pub` en repo y VPS). Sin ellos `release.yml` no corre; SEC-17 y SEC-19 siguen abiertos
- Confirmar D-035 (exportación de talleres dados de baja por volcado SQL; la puso el orquestador, sin confirmar) (`decisions/LOG.md`)
- Rotar la clave de RapidAPI y ponerla en `.env.prod` del VPS antes de desplegar v0.3.2 (`work/F1-seguridad/T-0002-clave-matricula-fuera-del-compose/log.md`)
- Producción: confirmar con SQL que no hubo registros ajenos antes de v0.3.1 (`work/F1-seguridad/T-0001-registro-superadmin/log.md`)
- Antes de desplegar la plataforma: generar la clave de firma de producción, añadirla a `contracts/platform/keyring.json` y crear el DNS del host público. Sin esto no arranca (`deployment-vps.md` §11.2b, T-0012)
- Contradicción sin resolver: `architecture/deployment-models.md` (dedicada sin licencia válida = solo lectura, D-018/D-042) frente a D-077 (`license: null` no cambia nada) (`decisions/LOG.md`)

## Salud (baseline 2026-11-23)

| Área | Estado |
|---|---|
| Seguridad | 1 P0 (SEC-02), 5 P1 abiertos (SEC-06 parcial, T-0021); SEC-09 P2 abierta (previa a E-02, decidir en `/release-check`); SEC-15…21 y SEC-36…43 (E-04) de diseño sin implementar salvo SEC-20; E-02 cerrada con SEC-26 a SEC-35 cerradas o aceptadas (`architecture/security.md`) |
| Tests back | T-0037: `src/push` 11 suites/224 ✅; push + assistant, work-slots, shop-day, work-order-services 78 suites/2.307 ✅; T-0036: settings + scripts-cli 10 suites/177 ✅ (21 fallos ajenos, idénticos en dev); T-0035: settings + display-screens 10 suites/137 ✅; T-0027a: `assistant`, `ai`, `estimations` 2083 ✅; T-0033: `work-orders` y `dashboard` 104 ✅; suite completa: 6 suites / 21 tests en rojo ya en `dev` (también tras T-0037) (customers ×2, vehicles ×2, capacity por fecha, security/tenant-isolation), ajenos a E-04 |
| Tests front | Vitest 211 (T-0036); Vitest 143 (T-0035, `app-branding`; T-0027b y T-0033); platform-web: 113 (T-0006); `server.cjs` node:test 3 (T-0011) |
| CI | solo `release.yml` (T-0007, manual, runner self-hosted): sin probar contra GitHub real; no hay CI por push ni PR |
| Deuda UI | 372 colores de paleta, 31 tablas nativas (`architecture/design-system.md`) |
| Flags API | 25 (`_generated/api-endpoints.md`) |
## Últimas entregas
- 2026-12-06 (feat, F-PWA/E-04) · Push frontend: activar avisos (con gesto; iPhone solo con la app instalada), interruptores por aviso, «Mis dispositivos», clic en el aviso lleva a la pantalla (SW con acuse y respaldo). Revisión de `security`: APTO; 3 P3 corregidos. Verificado: build ✅ (incl. `sw.js`); Vitest 305 ✅; node:test 7 ✅; eslint de lo tocado ✅; stack TLS local ✅ (sin VAPID: solo «Instalar app»). D-294 a D-298. Pendiente: commit y merge (usuario) y prueba con avisos reales (T-0039). Log en `work/F5-features/E-04-pwa-por-taller/T-0038-push-frontend/log.md`
- 2026-12-06 (feat, F-PWA/E-04) · Push backend: VAPID por entorno (opcional, con `warn` si falta), suscripciones, preferencias por aviso y tres avisos (asistente por aprobar, asignación al mecánico y alerta de tiempo en estado). Revisión de `security`: NO APTO por 1 P1 (diferencial de parsers en `endpoint`), corregido y APTO. Verificado: build ✅; push 224 ✅; suites tocadas 2.307 ✅; Docker local con y sin VAPID ✅ (201 y 410 de FCM). D-285 a D-293. Pendiente: commit y merge (usuario). Log en `work/F5-features/E-04-pwa-por-taller/T-0037-push-backend/log.md`

- 2026-12-06 (feat, F-PWA/E-04) · PWA instalable por taller: manifiesto e iconos públicos por clave del taller, service worker (`vite-plugin-pwa` 2.0.0), «Instalar app» (Android y pasos en iPhone), modo app, cabeceras y cámara en el proxy. Verificado: back build ✅ y jest 177 ✅ en `settings` y `scripts-cli`; front build ✅, Vitest 211 ✅, node:test 7 ✅; stack TLS local ✅; prueba del usuario en Chrome de escritorio con 2 problemas corregidos (iteración 2). D-277 a D-284. Pendiente: commit y merge (usuario) y prueba en dispositivos (T-0039). Log en `work/F5-features/E-04-pwa-por-taller/T-0036-pwa-instalable/log.md`
- 2026-12-05 · T-0027b (feat, F-VOICE) · frontend de datos extraídos: la frase de «Has dicho» marca cada dato con un badge de color por tipo (`EntityBadge`, tokens `--tag-*`); la lista abre su control en acordeón bajo la fila; Día/Hora lleva la elección de hueco y Cita las candidatas; sin «Editar datos» (`edit-details.tsx` eliminado); «Parar dictado» interpreta solo; pie con «Descartar» y «Confirmar» en una fila. Verificado: Vitest 133 ✅; build ✅; lint 16 previos, 0 nuevos; Docker local ✅; `generate --check` ✅; QA LISTO tras 2 vueltas; prueba manual aprobada por el usuario. D-231 a D-236. Pendiente: commit y merge (usuario); riesgos en `work/F5-features/T-0027-asistente-datos-extraidos/log.md`
- 2026-12-05 · T-0033 (feat, F5) · alerta por tiempo en estado: límite por estado en «Columnas del tablero» (5 min a 60 días); al superarlo, la OT se marca, sube primera en su columna (cabecera «N con alerta») y sale en el widget `workflow-alerts` de Inicio. Verificado: build back y front ✅; jest 104 ✅ en `work-orders` y `dashboard`; Vitest 67 ✅; Docker local ✅; `generate --check` ✅. D-218 a D-220. Pendiente: commit y merge (usuario); fuera de alcance (Hoy, TV, asistente) y riesgos en `work/F5-features/T-0033-alerta-tiempo-en-estado/log.md`
- 2026-12-05 · T-0032 (feat, E-03) · asistente con la cita de día sin hora: «cita el viernes» la crea sin hora (con hasta 3 huecos del día como alternativa); la tarjeta cambia entre sin hora y hueco; «pásala a las 10» da hora a una cita sin hora. Verificado: build back y front ✅; jest 1883 ✅ en `assistant`, `appointments` y `work-slots`; Vitest 61 ✅; Docker local ✅; `generate --check` ✅. D-212 a D-215. Pendiente: prueba manual con voz (usuario), commit (usuario) y riesgos en `work/F5-features/E-03-citas-dia-sin-hora/T-0032-asistente-cita-sin-hora/log.md`
