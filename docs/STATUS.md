# Estado del proyecto

> Estado vivo, máximo 60 líneas: lo antiguo pasa a `work/INDEX.md` o se borra. Lo actualiza el cierre de cada tarea. Las decisiones están en `decisions/LOG.md` y los cambios en `/CHANGELOG.md`.

**Actualizado:** 2026-12-03 · **Último tag:** v0.3.2 (2026-11-25, hotfix SEC-13; v0.3.1 y v0.3.2 pendientes de desplegar) · **Producción:** v0.2.0 publicado el 2026-11-17 (falta confirmar si ya está v0.3.0) · **Fase actual:** F1-seguridad

## En curso

- Épica E-02 (asistente de voz), prioritaria (D-090): T-0017 diseño, T-0018a/b backend hechos (D-092 a D-126); T-0019a/b frontend hechos (D-127 a D-132; T-0019b, D-133 a D-141), sin probar en móvil (HTTPS listo en código con T-0021; falta activarlo en el VPS, `deployment-vps.md` §10). T-0022 hecha (D-142 a D-149); T-0023 hecha (D-150 a D-153, crear cita por voz, sin pantalla); T-0024 hecha (D-154 a D-161, mover, anular, reactivar, trabajos y mecánico por voz, sin pantalla). T-0025 hecha (D-162 a D-167; tarjetas de cita y controles editables en todas las acciones; la prueba con IA real la hace el usuario). Pendiente T-0020 al final.
- Épica E-01 (F-PLATFORM) en pausa tras T-0007: T-0003 a T-0007, T-0012 y T-0013 hechas (spec, ADR 0004, esqueleto, clientes/instancias/talleres, contrato `/v1`, panel, planes y licencia firmada, cadena de releases). Siguiente: T-0014 (límites y caducidad, borrador). T-0015 (catálogo de versiones) ya tiene sus dependencias; T-0016 (scripts de tenant en imagen), nueva, borrador

## Siguiente (por orden)

1. Urgente, P2 en producción: hotfix SEC-22 (`server.cjs` del taller se cae con URI malformada): T-0011 preparada (`/ejecutar T-0011`, rama desde `main`)
2. **Prioridad (D-090): épica E-02** (F5, P2): **T-0020** (seguridad y regresión, borrador: `/nuevo-prompt T-0020` antes de `/ejecutar`). Requisito en producción: **T-0021 hecha** (HTTPS del taller, D-168 a D-176): **activar TLS en el VPS** (`deployment-vps.md` §10, con staging y redirect off primero) y probar el asistente en móvil; sin HTTPS, Chrome Android y Safari iOS quedan sin probar
2a. Después, E-01: T-0014 (borrador, afinar con `/nuevo-prompt T-0014`), T-0015 (catálogo, dependencias hechas) y T-0008a (agente). T-0008 a T-0010 en borrador hasta su turno. T-0016 antes de pasar el VPS a imágenes
2b. Pendientes de T-0013 (menores, `work/F4-lanzamiento/E-01-plataforma/T-0013-panel-contrato-v1/log.md`): tests del badge de `/instancias`, cancelar TOTP en rotar/revocar, errores de asignar/resolver
2c. Bug fuera de E-02 (P2, borrador): T-0026, RECEPTIONIST y ADMINISTRATION no leen clientes ni vehículos (`/nuevo-prompt T-0026`).
2d. Propuestas de backend para E-02 (sin carpeta; `/nuevo-prompt` cuando toque): buscador de citas para el asistente (`appointmentId` sin candidatas) y `lookup` de artículos del inventario para el asistente (R y AD, hoy «pendiente de pedir»).
3. Tarea F4 fuera de E-01 por crear: mudar la plataforma a un VPS aparte y rotar su clave antes de lanzar a clientes (SEC-16, D-028)
4. SEC-02 rate limiting · SEC-03 ValidationPipe global · infraestructura de tests de integración
5. Deuda de lint: `pnpm lint` del backend ya falla antes de T-0007 (17 errores) y su `--fix` reescribe ~125 ficheros (T-0023 los restauró; propuesta: `chore` aparte); `capacity.service.spec` depende de la fecha; arreglar también los errores preexistentes del frontend (16, react-hooks/set-state-in-effect)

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
| Seguridad | 1 P0 (SEC-02), 5 P1 abiertos (SEC-06 parcial, T-0021); SEC-15…21 de diseño sin implementar salvo SEC-20 (completa para `/v1`); SEC-23 a SEC-27 P3 nuevos (`architecture/security.md`) |
| Tests back | 52 specs; 6 suites preexistentes rotas (customers, vehicles, capacity, security); tests de aislamiento en users/maintenance (Prisma mock) |
| Tests front | platform-web: 113 (T-0006); apps/frontend: ninguno |
| CI | solo `release.yml` (T-0007, manual, runner self-hosted): sin probar contra GitHub real; no hay CI por push ni PR |
| Deuda UI | 372 colores de paleta, 31 tablas nativas (`architecture/design-system.md`) |
| Flags API | 25 (`_generated/api-endpoints.md`) |

## Últimas entregas

- 2026-12-03 · T-0021 (security, F4) · HTTPS del taller: proxy Caddy con TLS por entorno (`off` por defecto, `auto`, `internal`, `external`), redirección 302 y HSTS por fases, cabeceras, CORS estricto (403 sin traza), `TRUST_PROXY` por entorno y guía de paso en `deployment-vps.md` §10. Seguridad: NO APTO por un P1 en el comando de prueba del 443; corregido, APTO. Pendiente: activar TLS en el VPS (usuario), CSP completa en Report-Only y deuda SEC-06. D-168 a D-176. Pendientes en `work/F4-lanzamiento/T-0021-https-taller/log.md`
- 2026-12-03 · T-0025 (feat, E-02) · frontend de citas: crear (hueco o «Otra hora» en la zona del taller, mecánico, contacto, trabajos), mover, anular, «no se presentó», reactivar, añadir trabajos y asignar mecánico; controles editables en las diez acciones (D-161). Build en verde; lint sin errores nuevos; sin tests de front. Prueba con IA real, a cargo del usuario. D-162 a D-167. Pendientes en `work/F5-features/E-02-asistente-voz/T-0025-frontend-tarjetas-cita/log.md`
- 2026-12-03 · T-0024 (feat, E-02) · backend de acciones sobre citas existentes: mover, anular, «no se presentó», reactivar, añadir trabajos y asignar mecánico, con la cita localizada entre las del tenant (varias = duda) y relectura al aplicar. Matrícula sin formato español tras disparador como matrícula temporal. Sin pantalla (T-0025). D-154 a D-161. Pendientes en `work/F5-features/E-02-asistente-voz/T-0024-backend-acciones-citas/log.md`
- 2026-12-03 · T-0023 (feat, E-02) · backend de crear cita por voz: fechas habladas calculadas por el backend, nombre y teléfono tokenizados antes de la IA, minutos dictados o estimados, 3 huecos de la capacidad con «Otra hora» y revalidación al aplicar; crear OT admite el contacto dictado. Sin pantalla (T-0025). D-150 a D-153. Pendientes en `work/F5-features/E-02-asistente-voz/T-0023-backend-cita-voz/log.md`
- 2026-12-02 · T-0022 (feat, E-02) · paridad del asistente con el modo manual: el material guarda la unidad dictada (500 ml → 0,5 L, con test), tarifa de MO en Ajustes > Empresa, OT sin vehículo ni trabajos, buscadores de OT y vehículo, labores al fichar por rol. Permisos sin cambios. Seguridad: 4 puntos abiertos (SEC-28 a SEC-31) para T-0020. D-142 a D-149. Pendientes en `work/F5-features/E-02-asistente-voz/T-0022-paridad-modo-manual/log.md`
- 2026-12-02 · T-0019b (feat, E-02) · frontend del asistente: tarjetas editables de MO, material y crear OT, «Volver a hablar», bandeja `/asistente` y `/asistente/por-aprobar` (ADMIN aprueba, corrige o rechaza), contador en el menú y `authorName` en el backend. Sin tests de front. D-133 a D-141 (ampliación: paridad y citas por voz). Pendientes en `work/F5-features/E-02-asistente-voz/T-0019-frontend-asistente-voz/log.md`
- 2026-12-02 · T-0019a (feat, E-02) · frontend del asistente de voz: grabadora de 60 s, borrador, fichajes, Ajustes > Asistente y botones (micrófono en móvil, cta en sidebar, cabecera de OT). Build en verde; sin tests de front. D-127…D-132. Pendientes (móvil sin HTTPS, Vitest, «un 234») en `work/F5-features/E-02-asistente-voz/T-0019-frontend-asistente-voz/log.md`
- 2026-12-01 · T-0018b (feat, E-02) · backend del asistente con IA: voz a texto en la nube (Groq, OpenAI, Gemini), interpretación sin datos personales, MO, material y crear OT con aprobación del ADMIN, feature `voiceAi` en la plataforma. Sin interfaz. Seguridad: APTO, P3 corregidos. 771/771 en las suites tocadas; 21 fallos previos en `dev`. D-115…D-126. Pendientes (Groq real, spike) en `work/F5-features/E-02-asistente-voz/T-0018-backend-asistente-voz/log.md`
- 2026-12-01 · T-0018a (feat, E-02) · núcleo del asistente en backend: borradores por texto, fichajes, resolución de matrícula/OT/trabajo, matriz de roles, aprobación, caducidad, limitador y `tenant:features --voice-ai`. Sin interfaz. 349/349 en las suites tocadas; 21 fallos previos en `dev`, ajenos. D-104…D-114. Pendientes en `work/F5-features/E-02-asistente-voz/T-0018-backend-asistente-voz/log.md`
- 2026-12-01 · T-0007 (chore, E-01) · cadena de releases: imágenes `taller-backend`/`frontend`/`migrate` firmadas con cosign en GHCR privado, `release.json` firmado (también OCI), compose de instancia por imágenes y `deploy.sh --image-tag`. Seguridad: APTO tras 3 vueltas; SEC-17 y SEC-19 abiertos hasta los pasos manuales. D-079…D-086
- 2026-11-28 · T-0006 (feat, E-01) · planes y features de plan: catálogo con límites, licencia por taller o instancia con sobrescrituras, `license.features` firmada en el estado deseado y licencia automática con el predeterminado en las altas. Seguridad: APTO, P3 corregidos. D-072…D-077. Con `license: null` la instancia no cambia nada
- 2026-11-27 · T-0013 (feat, E-01) · panel del contrato v1: estado de cada instancia y "Sin contacto", alertas, rotar/revocar clave (token de un solo uso), talleres "Por asignar" y Inicio con alertas. Seguridad: APTO, P3 aplicado. D-068…D-070. `platform-api` sin cambios
- 2026-11-26 · T-0012 (feat, E-01) · contrato v1: registro con token de un solo uso y adopción de talleres, latido con estado deseado firmado (EdDSA), rotación y revocación de clave, alertas y fixtures; host público separado. Seguridad: APTO CON CAMBIOS, corregido y re-revisado. D-058…D-067. Sin UI (T-0013)
- 2026-11-26 · T-0005 (feat, E-01) · clientes, instancias y talleres gestionados: modelo con una sola SaaS, estados, secretos de alta (una vez, solo hash) y panel con reauth TOTP. Seguridad: APTO, P3 corregidos. D-053…D-057. Sin hablar aún con instancias (T-0012)
