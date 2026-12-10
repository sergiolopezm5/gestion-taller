# Estado del proyecto

> Estado vivo, máximo 60 líneas: lo antiguo pasa a `work/INDEX.md` o se borra. Lo actualiza el cierre de cada tarea. Las decisiones están en `decisions/LOG.md` y los cambios en `/CHANGELOG.md`.

**Actualizado:** 2026-12-10 · **Último tag:** v0.5.0 (2026-12-06, local: falta push y publicar; E-03, E-04, T-0027, T-0029, T-0033) · **Producción:** v0.2.0 publicado el 2026-11-17 (confirmar si ya está v0.4.0) · **Fase actual:** F1-seguridad

## En curso

- Épica E-02 (asistente de voz) **hecha** (D-090; T-0017 a T-0025 y T-0020, D-092 a D-183). Pendiente del usuario: prueba con IA real y en móvil (guion F en `work/F5-features/E-02-asistente-voz/T-0020-seguridad-regresion-asistente-voz/log.md`), que exige HTTPS en el VPS (`deployment-vps.md` §10).
- Épica E-03 (citas de día sin hora) **hecha** (D-199 a D-215; T-0030 backend y ADR 0007, T-0031 frontend, T-0032 asistente). Pendiente del usuario: recorrido manual de T-0031 y T-0032 en Docker local y prueba de voz con IA real. Commits y merge de T-0032 en su rama, a cargo del usuario.
- T-0027 (F-VOICE, datos extraídos) **hecha**: a (D-225 a D-230) y b (D-231 a D-236), en `feat/T-0027b-asistente-badges-editables`, sin commit ni merge (usuario).
- Épica E-01 (F-PLATFORM) en pausa tras T-0007: T-0003 a T-0007, T-0012 y T-0013 hechas (spec, ADR 0004, esqueleto, clientes/instancias/talleres, contrato `/v1`, panel, planes y licencia firmada, cadena de releases). Siguiente: T-0014 (límites y caducidad, borrador). T-0015 (catálogo de versiones) ya tiene sus dependencias; T-0016 (scripts de tenant en imagen), nueva, borrador
- Épica E-04 (PWA por taller) **hecha** (T-0034 a T-0039; D-237 a D-308; ADR 0008). T-0039: `security` APTO (SEC-36 a SEC-45). Pendiente del usuario: la prueba en dispositivos (guion en `work/F5-features/E-04-pwa-por-taller/T-0039-seguridad-dispositivos-pwa/log.md`), que no se hizo antes de cerrar. Fuera de la épica: `/schedule` con `?date=` y el resultado del WebAPK en LAN (`deployment-vps.md` §10.6)

## Siguiente (por orden)

00. Usuario: empujar `main`, `dev` y el tag `v0.5.0`, lanzar `release.yml` y desplegar (con backup). Después, E-05 (T-0040 y T-0041 primero; T-0042 es el P0 SEC-02, aceptado solo para v0.5.0, D-309)
0a. E-06 (detalle de OT, F2-ui) en curso: T-0049 hecha. Siguiente T-0050 (modales con cierre explícito; depende de T-0049, cumplida) → T-0051 (OT facturada bloqueada) → T-0052 → T-0053; T-0054 (backend, servicio principal) en paralelo a T-0052/53 → T-0055. Preguntas abiertas: aplicar D-004 («Ticajes» → «Fichajes») en toda la app y el nombre «General de la OT» (`work/F2-ui/E-06-detalle-ot/README.md`)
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
| Seguridad | 1 P0 (SEC-02), 5 P1 abiertos (SEC-06 parcial, T-0021); SEC-09 P2 abierta (previa a E-02, decidir en `/release-check`); SEC-15…21 de diseño sin implementar salvo SEC-20; E-04 cerrada con SEC-36 a SEC-44 cerradas o aceptadas y SEC-45 (Node 20, P2) abierta; E-02 cerrada con SEC-26 a SEC-35 cerradas o aceptadas (`architecture/security.md`) |
| Tests back | T-0039: suites de E-04 + `common` 94/2.548 ✅, suite completa 21 fallos previos; T-0037: `src/push` 11 suites/224 ✅; push + assistant, work-slots, shop-day, work-order-services 78 suites/2.307 ✅; T-0036: settings + scripts-cli 10 suites/177 ✅ (21 fallos ajenos, idénticos en dev); T-0035: settings + display-screens 10 suites/137 ✅; T-0027a: `assistant`, `ai`, `estimations` 2083 ✅; T-0033: `work-orders` y `dashboard` 104 ✅; suite completa: 6 suites / 21 tests en rojo ya en `dev` (también tras T-0037) (customers ×2, vehicles ×2, capacity por fecha, security/tenant-isolation), ajenos a E-04 |
| Tests front | Vitest 310 (T-0039); Vitest 211 (T-0036); Vitest 143 (T-0035, `app-branding`; T-0027b y T-0033); platform-web: 113 (T-0006); `server.cjs` node:test 3 (T-0011) |
| CI | solo `release.yml` (T-0007, manual, runner self-hosted): sin probar contra GitHub real; no hay CI por push ni PR |
| Deuda UI | 372 colores de paleta, 31 tablas nativas (`architecture/design-system.md`) |
| Flags API | 25 (`_generated/api-endpoints.md`) |
## Últimas entregas
- 2026-12-10 (fix, F-WO/E-06) · T-0049 · Shell móvil fijo: topbar y barra inferior siempre visibles; solo hace scroll `main` (documento bloqueado solo en el shell privado); con teclado el shell se encoge y el campo enfocado se ve; drawers medidos sin `innerHeight` y sin reposicionar vaul. Verificado: build ✅; Vitest 333 ✅ (23 nuevos); eslint de lo tocado ✅; lint global 15 previos (−1). Validado por el usuario en iPhone (PWA). D-319 a D-321. En `dev` (sin push). Log en `work/F2-ui/E-06-detalle-ot/T-0049-shell-movil-fijo/log.md`
- 2026-12-06 (chore, F-PWA/E-04) · T-0039 · Revisión de seguridad y cierre de E-04. `security` APTO CON CAMBIOS → APTO. Corregido: el bucle del interruptor de emergencia del SW, los overrides de dependencias (sin avisos high ni critical) con `SafeFileInterceptor` (multer ≥ 2.1 daba 500), la cola del logo con tope y una subida por taller, el agente propio para push, el test de Ultra HDR y `default_sni` en `internal` (la dedicada con IP fija no abría por HTTPS). Verificado: suites de E-04 ✅, suite completa con los 21 fallos previos, Vitest 310 ✅, proxy, nginx y env ✅. D-299 a D-308. Prueba en dispositivos no ejecutada (aceptado por el usuario). Log en `work/F5-features/E-04-pwa-por-taller/T-0039-seguridad-dispositivos-pwa/log.md`
- 2026-12-06 (feat, F-PWA/E-04) · Push frontend: activar avisos (con gesto; iPhone solo con la app instalada), interruptores por aviso, «Mis dispositivos», clic en el aviso lleva a la pantalla (SW con acuse y respaldo). Revisión de `security`: APTO; 3 P3 corregidos. Verificado: build ✅ (incl. `sw.js`); Vitest 305 ✅; node:test 7 ✅; eslint de lo tocado ✅; stack TLS local ✅ (sin VAPID: solo «Instalar app»). D-294 a D-298. Pendiente: commit y merge (usuario) y prueba con avisos reales (T-0039). Log en `work/F5-features/E-04-pwa-por-taller/T-0038-push-frontend/log.md`
- 2026-12-06 (feat, F-PWA/E-04) · Push backend: VAPID por entorno (opcional, con `warn` si falta), suscripciones, preferencias por aviso y tres avisos (asistente por aprobar, asignación al mecánico y alerta de tiempo en estado). Revisión de `security`: NO APTO por 1 P1 (diferencial de parsers en `endpoint`), corregido y APTO. Verificado: build ✅; push 224 ✅; suites tocadas 2.307 ✅; Docker local con y sin VAPID ✅ (201 y 410 de FCM). D-285 a D-293. Pendiente: commit y merge (usuario). Log en `work/F5-features/E-04-pwa-por-taller/T-0037-push-backend/log.md`

- 2026-12-06 (feat, F-PWA/E-04) · PWA instalable por taller: manifiesto e iconos públicos por clave del taller, service worker (`vite-plugin-pwa` 2.0.0), «Instalar app» (Android y pasos en iPhone), modo app, cabeceras y cámara en el proxy. Verificado: back build ✅ y jest 177 ✅ en `settings` y `scripts-cli`; front build ✅, Vitest 211 ✅, node:test 7 ✅; stack TLS local ✅; prueba del usuario en Chrome de escritorio con 2 problemas corregidos (iteración 2). D-277 a D-284. Pendiente: commit y merge (usuario) y prueba en dispositivos (T-0039). Log en `work/F5-features/E-04-pwa-por-taller/T-0036-pwa-instalable/log.md`
- 2026-12-05 · T-0027b (feat, F-VOICE) · frontend de datos extraídos: la frase de «Has dicho» marca cada dato con un badge de color por tipo (`EntityBadge`, tokens `--tag-*`); la lista abre su control en acordeón bajo la fila; Día/Hora lleva la elección de hueco y Cita las candidatas; sin «Editar datos» (`edit-details.tsx` eliminado); «Parar dictado» interpreta solo; pie con «Descartar» y «Confirmar» en una fila. Verificado: Vitest 133 ✅; build ✅; lint 16 previos, 0 nuevos; Docker local ✅; `generate --check` ✅; QA LISTO tras 2 vueltas; prueba manual aprobada por el usuario. D-231 a D-236. Pendiente: commit y merge (usuario); riesgos en `work/F5-features/T-0027-asistente-datos-extraidos/log.md`
