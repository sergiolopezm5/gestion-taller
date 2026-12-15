# Estado del proyecto

> Estado vivo, máximo 60 líneas: lo antiguo pasa a `work/INDEX.md` o se borra. Lo actualiza el cierre de cada tarea. Las decisiones están en `decisions/LOG.md` y los cambios en `/CHANGELOG.md`.

**Actualizado:** 2026-12-15 · **Último tag:** v0.6.0 (2026-12-13; pendiente del merge, el tag y el despliegue, que hace el usuario) · **Producción:** v0.5.0 (confirmado por el usuario el 2026-12-13) · **Fase actual:** F1-seguridad

## En curso
- Épica E-09 (no perder datos en la OT) **hecha**: T-0079 y T-0080 (D-437 a D-445; SEC-57 P3). Pendiente del usuario: probar en iPhone la firma, el giro y el borrador tras desplegar; commit y merge de `fix/T-0079-formularios-ot-estables` y `feat/T-0080-borrador-ot-y-recepcion`.
- Épica E-08 (fluidos por matrícula, F5) en curso: T-0071, T-0072 y T-0073 **hechas** (backend Castrol/TotalEnergies, IADA con cruce, tarjeta en OT y ficha; D-417 a D-434; SEC-55 con riesgo activo: 403 de TotalEnergies). Pendiente del usuario: commit y merge de `feat/T-0073-fluidos-tarjeta-ot-vehiculo`, de `feat/T-0072-fluidos-iada-cruce` y de T-0071. Siguiente: T-0074.
- Épica E-05 (deuda de v0.5.0) en curso: T-0040, T-0041, T-0042, T-0044 y T-0046 **hechas** (D-389 a D-394, D-400 a D-406; SEC-02, SEC-05 y SEC-51 cerrados). Fuera de v0.6.0 (D-407, v0.7.0 sin excepciones): T-0043, T-0045, T-0047 y T-0048. Nuevas, sin preparar: T-0065 (SEC-52, P1), T-0066 (SEC-53, P2), T-0067 (SEC-54), T-0068 (tests), T-0069 (bundle).
- Épica E-07 (errores de producción) **hecha** (T-0056 a T-0064; D-358 a D-399; ADR 0009 y 0010). Pendiente del usuario: prueba manual de T-0060 y T-0061, commit y merge de T-0061; T-0062 sin prueba con IA real; T-0063 sin prueba manual; T-0064 en dispositivos reales tras desplegar (TLS, SEC-48)
- Épica E-02 (asistente de voz) **hecha** (D-090; T-0017 a T-0025 y T-0020, D-092 a D-183). Pendiente del usuario: prueba con IA real y en móvil (guion F en `work/F5-features/E-02-asistente-voz/T-0020-seguridad-regresion-asistente-voz/log.md`), que exige HTTPS en el VPS (`deployment-vps.md` §10).
- Épica E-03 (citas de día sin hora) **hecha** (D-199 a D-215; T-0030 backend y ADR 0007, T-0031 frontend, T-0032 asistente). Pendiente del usuario: recorrido manual de T-0031 y T-0032 en Docker local y prueba de voz con IA real. Commits y merge de T-0032 en su rama, a cargo del usuario.
- Épica E-01 (F-PLATFORM) en pausa tras T-0007: T-0003 a T-0007, T-0012 y T-0013 hechas (spec, ADR 0004, esqueleto, clientes/instancias/talleres, contrato `/v1`, panel, planes y licencia firmada, cadena de releases). Siguiente: T-0014 (límites y caducidad, borrador). T-0015 (catálogo de versiones) ya tiene sus dependencias; T-0016 (scripts de tenant en imagen), nueva, borrador
- Épica E-04 (PWA por taller) **hecha** (T-0034 a T-0039; D-237 a D-308; ADR 0008). T-0039: `security` APTO (SEC-36 a SEC-45). Pendiente del usuario: la prueba en dispositivos (guion en `work/F5-features/E-04-pwa-por-taller/T-0039-seguridad-dispositivos-pwa/log.md`), que no se hizo antes de cerrar. Fuera de la épica: `/schedule` con `?date=` y el resultado del WebAPK en LAN (`deployment-vps.md` §10.6)

## Siguiente (por orden)

0-v061. Fallos de v0.6.1 (preparados el 2026-12-14, cada uno en conversación nueva desde `dev`), por orden:
  - T-0075 **hecha** (D-435, D-436): tras desplegar, comprobar `.env.prod` (H3) y el iPhone. T-0076 **hecha** (fichajes con vehículo temporal). T-0077 **hecha** (D-446; prueba en Docker local aprobada por el usuario). T-0078 **hecha** (D-428 y D-447: citas sin «Añadir descripción»; placeholder de fecha y hora en iOS). Fallos v0.6.1 completos.
0c1. E-10 (fluidos, mejoras de uso, F5) preparada: T-0081 y T-0082 listas y en paralelo (`/ejecutar T-0081`, opus/high/plan; `/ejecutar T-0082`, sonnet/high/plan); T-0083 a T-0085 en borrador. T-0074 pasa al final de E-10.
0c0. E-08 (fluidos, F5): **T-0074 al final de E-10** (revisión de seguridad de la épica; revisar el 403 de TotalEnergies), en conversación nueva. Acceso oficial a los datos: pedirlo al distribuidor u Olyslager (D-413)
00. Usuario: merge de v0.6.0, tag `v0.6.0` y despliegue (con backup). Antes, `JWT_EXPIRES_IN` de `.env.prod` en 15m o sin esa línea (`deployment-vps.md`, Sesión). Cada dispositivo vuelve a entrar una vez T-0070 **hecha** (`fix/T-0070-visita-sigue-servicios-al-editar`): commit y merge del usuario; prueba en iPhone del detalle de cita.
0. Siguiente: E-05 restante para v0.7.0, empezando por la fuga de la TV (SEC-52, T-0065); después SEC-53 (T-0066). Tareas por crear con `/nuevo-prompt`
0a. E-06 (detalle de OT, F2-ui) **hecha** con T-0055 (vista «Trabajos», totales y «General de la OT»; D-346 a D-356; T-0049 a T-0055). Pendiente del usuario: probar en iPhone el teclado del EntityPicker y el arrastre del diálogo de reordenar. Commit y merge de T-0055 pendientes. Preguntas abiertas: ninguna. Riesgos en `work/F2-ui/E-06-detalle-ot/T-0055-vista-trabajo-ot/log.md`
0b. T-0029 en `dev` (publicar con la próxima versión). Riesgo: marca fuera de `CAR_BRANDS` (p. ej. Lancia) se pierde sin aviso (`estimations/lib/job-text.ts`)
0c. Usuario: recorrido manual de E-03 en Docker local (calendario, jornada, TV y asistente con voz)
1. Usuario: activar TLS en el VPS (SEC-48: con TLS off la cookie de sesión viaja en claro) (`deployment-vps.md` §10, staging y redirect off primero) y probar el asistente en móvil y con IA real (guion F de T-0020). E-02 cerrada en código
2a. Después, E-01: T-0014 (borrador, afinar con `/nuevo-prompt T-0014`), T-0015 (catálogo, dependencias hechas) y T-0008a (agente). T-0008 a T-0010 en borrador hasta su turno. T-0016 antes de pasar el VPS a imágenes
2b. Pendientes de T-0013 (menores, `work/F4-lanzamiento/E-01-plataforma/T-0013-panel-contrato-v1/log.md`): tests del badge de `/instancias`, cancelar TOTP en rotar/revocar, errores de asignar/resolver
2c. Bug fuera de E-02 (P2, borrador): T-0026, RECEPTIONIST y ADMINISTRATION no leen clientes ni vehículos (`/nuevo-prompt T-0026`).
2d. Propuestas de backend para E-02 (sin carpeta; `/nuevo-prompt` cuando toque): buscador de citas para el asistente (`appointmentId` sin candidatas) y `lookup` de artículos del inventario para el asistente (R y AD, hoy «pendiente de pedir»).
2f. Bug previo a T-0027 (P2, sin carpeta; `/nuevo-prompt` cuando toque): un número suelto de 4 cifras («Peugeot 308 de 2015») se toma como `digitsHint` y bloquea ADD_MATERIAL aunque haya OT de contexto
2g. E-04 cerrada. Usuario: probar la matriz de dispositivos de T-0039 en `https://<IP>` (cada ✘ → `/nuevo-prompt`). Tareas por crear con `/nuevo-prompt`: subir Node 20 → 22/24 LTS por digest (SEC-45, D-307, P2) y dependencias (Nest 11 / express 5 para los 4 moderados y quitar los overrides de D-299; `react-router` ≥ 7.18.3, D-305). Deuda: precache de 2,75 MB (D-281), limitadores en memoria por proceso, prettier en `work-slots` y `shop-day`, `GET /me` duplicado (`me.controller.ts`)
3. Tarea F4 fuera de E-01 por crear: mudar la plataforma a un VPS aparte y rotar su clave antes de lanzar a clientes (SEC-16, D-028)
4. SEC-02 rate limiting · SEC-03 ValidationPipe global · infraestructura de tests de integración
5. Deuda de tests: `pnpm test` fuera del gate de `release.yml` (otra tarea); un fallo suelto de `safe-file-interceptor` con reloj adelantado, sin identificar (T-0041).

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
| Seguridad | 0 P0 (SEC-02 **cerrado** en T-0042, D-400 a D-404). P1 abiertos: SEC-03, SEC-04, SEC-06 (parcial; X-Forwarded-For aceptado), SEC-07 y SEC-52 (fuga de datos de la TV, v0.7.0). P2 nuevo: SEC-53 (baja de empleados, v0.7.0). P3 nuevo: SEC-57 (borradores en localStorage, aceptado). SEC-05 **cerrado** en T-0046 (D-394). SEC-14 cerrado en tiempos (residual P3). SEC-48 (P2, TLS) y SEC-49/50 (P3) abiertos por T-0064. SEC-09 P2 abierta; SEC-15…21 de diseño sin implementar salvo SEC-20; SEC-45 (Node 20, P2) abierta; E-02, E-04 y E-07 cerradas (`architecture/security.md`) |
| Lint | Back 0 errores y front 0 (T-0040); `pnpm lint` solo comprueba, `pnpm lint:fix` arregla (D-389) |
| Tests back | T-0075: 186 suites / 4387 ✅ (lint, build ✅); T-0072: 186 suites / 4368 ✅ (lint, build ✅); T-0042: 171 suites / 3931 ✅ (lint, build ✅); T-0046: 166 suites / 3807 ✅; T-0041: suite en verde y estable (D-392, D-393) |
| Tests front | Vitest 1367 (T-0077 y T-0078, 165 ficheros; lint y build ✅) · Vitest 1340 (T-0080, 161 ficheros; lint y build ✅) · Vitest 1295 (T-0079) · Vitest 1248 + server.test (T-0073, 145 ficheros, +76) · Vitest 1180 (T-0070, 138 ficheros) · Vitest 1162 + node:test 7 (T-0042, `login-form` y `login-error`); Vitest 1135 (T-0061, 134 ficheros, +113 con 16 ficheros nuevos; lint con 1 error previo de signature-pad); Vitest 1020 (T-0060, 118 ficheros); Vitest 813 (T-0059, +131); Vitest 682 (T-0058); Vitest 601 (T-0063); Vitest 593 (T-0057); Vitest 584 (T-0056); Vitest 566 (T-0055); Vitest 459 (T-0054); Vitest 444 (T-0053); Vitest 396 (T-0052); Vitest 373 (T-0051) y node:test 7 (T-0050); Vitest 310 (T-0039); Vitest 211 (T-0036); Vitest 143 (T-0035); platform-web: 113 (T-0006); `server.cjs` node:test 3 (T-0011) |
| CI | solo `release.yml` (T-0007, manual, runner self-hosted): sin probar contra GitHub real; no hay CI por push ni PR |
| Deuda UI | 257 colores de paleta en features (T-0073; 298 en T-0055; 326 en T-0053), 31 tablas nativas, 7 ficheros >600 líneas (`architecture/design-system.md`) |
## Últimas entregas
- 2026-12-15 (frontend, F-APPT) · T-0078 · Citas: sin «Añadir descripción» en los servicios (las existentes se ven); fecha y hora vacías con placeholder en iOS. D-447. Log en `work/F4-lanzamiento/T-0078-cita-sin-descripcion-y-fecha-ios/log.md`
- 2026-12-15 (frontend, F-APPT) · T-0077 · Selectores: lo escrito se conserva al cancelar el alta; «Recibir» crea cliente y vehículo con las altas rápidas. D-446. Log en `work/F4-lanzamiento/T-0077-selectores-texto-y-crear-en-recepcion/log.md`
