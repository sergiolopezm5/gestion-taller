# Registro de tareas

Estados: `borrador` (falta afinarla tras el diseño de otra tarea) · `preparado` · `en-curso` · `hecho` · `bloqueado` · `descartado`.

## Épicas

Una épica agrupa varias tareas relacionadas. Su `README.md` tiene el objetivo, el orden y las dependencias.

| ID | Fecha | Fase | Título | Tareas | Estado | Carpeta |
|---|---|---|---|---|---|---|
| E-11 | 2026-12-16 | F5 | Fluidos, más marcas: enlaces a buscadores oficiales y proveedores Motul, Shell y Eni | T-0087 a T-0090 | hecho | `F5-features/E-11-fluidos-mas-marcas/` |
| E-10 | 2026-12-15 | F5 | Fluidos, mejoras de uso (sección propia, proveedor elegido con logos, alternativas, IADA comerciales e imágenes de botes) | T-0081 a T-0085 | hecho | `F5-features/E-10-fluidos-mejoras/` |
| E-09 | 2026-12-14 | F4 | No perder los datos al crear o recibir una OT (giro del móvil, reinicios, errores invisibles, borrador autoguardado, guardia al actualizar) | T-0079 a T-0080 | hecho | `F4-lanzamiento/E-09-no-perder-datos-ot/` |
| E-08 | 2026-12-14 | F5 | Fluidos y capacidades por matrícula (Castrol, TotalEnergies/ELF, IADA) en la OT y la ficha del vehículo | T-0071 a T-0074 | hecho | `F5-features/E-08-fluidos-por-matricula/` |
| E-07 | 2026-12-12 | F4 | Errores vistos en producción (sesión caducada, citas sin hora y límites, base de formularios RHF + zod, asistente, ICS, sesión larga) | T-0056 a T-0064 | hecho | `F4-lanzamiento/E-07-errores-produccion/` |
| E-06 | 2026-12-10 | F2 | Detalle de OT usable en móvil y escritorio (shell fijo, modales seguros, OT facturada bloqueada, cabecera compacta, trabajo simplificado) | T-0049 a T-0055 | hecho | `F2-ui/E-06-detalle-ot/` |
| E-05 | 2026-12-06 | F4 | Gate de release en verde y riesgos abiertos de la app del taller (deuda de v0.5.0; v0.7.0 sin excepciones) | T-0040 a T-0069 | en-curso | `F4-lanzamiento/E-05-deuda-v0-5-0/` |
| E-04 | 2026-12-05 | F5 | App instalable (PWA) por taller | T-0034 a T-0039 | hecho | `F5-features/E-04-pwa-por-taller/` |
| E-03 | 2026-12-04 | F5 | Citas de día sin hora | T-0030 a T-0032 | hecho | `F5-features/E-03-citas-dia-sin-hora/` |
| E-02 | 2026-12-01 | F5 | Asistente de voz para el taller | T-0017 a T-0025 (T-0018a/b, T-0019a/b, T-0020) | hecho | `F5-features/E-02-asistente-voz/` |
| E-01 | 2026-11-25 | F4 | Plataforma de gestión de clientes y actualizaciones | T-0003 a T-0010 | en-curso | `F4-lanzamiento/E-01-plataforma/` |

## Tareas

Una línea por tarea, la más reciente arriba. En la columna Épica, `—` si la tarea va suelta.

| ID | Fecha | Fase | Épica | Tipo | Prio | Título | Estado | Carpeta |
|---|---|---|---|---|---|---|---|---|
| T-0092 | 2026-12-16 | F2 | — | bug | P1 | EntityPicker en táctil: capa a pantalla completa sobre el teclado (móvil y tablet) | hecho | `F2-ui/T-0092-entitypicker-tactil-pantalla-completa/` |
| T-0091 | 2026-12-16 | F5 | — | fix | P2 | Fluidos: alternativas de Shell en su bloque y botones de proveedor en una sola lista | hecho | `F5-features/T-0091-fluidos-alternativas-botones/` |
| T-0090 | 2026-12-16 | F5 | E-11 | feature | P2 | Fluidos: proveedor Eni a partir del vehículo de Castrol | hecho | `F5-features/E-11-fluidos-mas-marcas/T-0090-fluidos-proveedor-eni/` |
| T-0089 | 2026-12-16 | F5 | E-11 | feature | P2 | Fluidos: proveedor Shell con datos e imágenes | hecho | `F5-features/E-11-fluidos-mas-marcas/T-0089-fluidos-proveedor-shell/` |
| T-0088 | 2026-12-16 | F5 | E-11 | feature | P2 | Fluidos: proveedor Motul con datos e imágenes | hecho | `F5-features/E-11-fluidos-mas-marcas/T-0088-fluidos-proveedor-motul/` |
| T-0087 | 2026-12-16 | F5 | E-11 | ui | P2 | Fluidos: botones a los buscadores oficiales con la matrícula | hecho | `F5-features/E-11-fluidos-mas-marcas/T-0087-fluidos-enlaces-buscadores-oficiales/` |
| T-0086 | 2026-12-15 | F5 | — | docs | P3 | Despliegue en VPS: `tenant:features --fluids-lookup` y variables `FLUIDS_*` en §3 y §5.1 | hecho | — (sin carpeta: solo `docs/deployment-vps.md`) |
| T-0085 | 2026-12-15 | F5 | E-10 | ui | P2 | Fluidos: imágenes de botes en la interfaz (miniatura, nombre y ampliar) | hecho | `F5-features/E-10-fluidos-mejoras/T-0085-fluidos-imagenes-botes-ui/` |
| T-0084 | 2026-12-15 | F5 | E-10 | feature | P2 | Fluidos: imágenes de botes en el backend (global por instancia, descarga segura) | hecho | `F5-features/E-10-fluidos-mejoras/T-0084-fluidos-imagenes-botes-backend/` |
| T-0083 | 2026-12-15 | F5 | E-10 | ui | P2 | Fluidos: proveedores con logos, restantes al final y categoría de IADA | hecho | `F5-features/E-10-fluidos-mejoras/T-0083-fluidos-ui-proveedores-iada-categoria/` |
| T-0082 | 2026-12-15 | F5 | E-10 | ui | P2 | Fluidos: sección propia en el sidebar, tipos colapsables, alternativas y acceso rápido con drawer | hecho | `F5-features/E-10-fluidos-mejoras/T-0082-fluidos-ui-estructura-acceso-rapido/` |
| T-0081 | 2026-12-15 | F5 | E-10 | feature | P2 | Fluidos: contrato de proveedores y productos (recomendado, alternativas, imagen de origen, categoría IADA) | hecho | `F5-features/E-10-fluidos-mejoras/T-0081-fluidos-contrato-proveedores-productos/` |
| T-0080 | 2026-12-14 | F4 | E-09 | feature | P1 | Borrador autoguardado de «Nueva OT» y «Recibir vehículo» (con firma) y guardia al actualizar la app | hecho | `F4-lanzamiento/E-09-no-perder-datos-ot/T-0080-borrador-ot-y-recepcion/` |
| T-0079 | 2026-12-14 | F4 | E-09 | bug | P1 | Formularios de OT estables al girar, sin reinicios y con errores visibles | hecho | `F4-lanzamiento/E-09-no-perder-datos-ot/T-0079-formularios-ot-estables/` |
| T-0078 | 2026-12-14 | F4 | — | ui | P3 | Citas: ocultar «Añadir descripción» del servicio y placeholder de fecha y hora en iPhone | hecho | `F4-lanzamiento/T-0078-cita-sin-descripcion-y-fecha-ios/` |
| T-0077 | 2026-12-14 | F4 | — | bug | P2 | Selectores: conservar lo escrito al cancelar el alta y permitir crear cliente y vehículo al recibir una cita | hecho | `F4-lanzamiento/T-0077-selectores-texto-y-crear-en-recepcion/` |
| T-0076 | 2026-12-14 | F4 | — | bug | P2 | Fichajes: mostrar la matrícula y el vehículo temporal de la OT | hecho | `F4-lanzamiento/T-0076-fichajes-matricula-temporal/` |
| T-0075 | 2026-12-14 | F4 | — | bug | P1 | Sesión sin «Recordarme» de 7 días y cierre a los 15 min en la PWA de iOS | hecho | `F4-lanzamiento/T-0075-sesion-sin-recordarme-7-dias/` |
| T-0074 | 2026-12-14 | F5 | E-08 | security | P2 | Fluidos: revisión de seguridad de la épica (SSRF, tenant, datos a terceros, degradación) | hecho | `F5-features/E-08-fluidos-por-matricula/T-0074-fluidos-seguridad-epica/` |
| T-0073 | 2026-12-14 | F5 | E-08 | feature | P2 | Fluidos: tarjeta «Fluidos y capacidades» en la OT y en la ficha del vehículo, selectores de IADA e interruptor en Integraciones | hecho | `F5-features/E-08-fluidos-por-matricula/T-0073-fluidos-tarjeta-ot-vehiculo/` |
| T-0072 | 2026-12-14 | F5 | E-08 | feature | P2 | Fluidos: proveedor IADA (parser HTML) y cruce con Castrol | hecho | `F5-features/E-08-fluidos-por-matricula/T-0072-fluidos-iada-cruce/` |
| T-0071 | 2026-12-14 | F5 | E-08 | feature | P2 | Fluidos por matrícula: backend con Castrol y TotalEnergies (módulo, caché por matrícula, interruptores plan/taller) | hecho | `F5-features/E-08-fluidos-por-matricula/T-0071-fluidos-backend-castrol-total/` |
| T-0070 | 2026-12-14 | F4 | — | bug | P1 | Agenda: la visita sigue a los servicios al editar la cita y el detalle no despliega «Mecánico» al abrirse en iPhone (bugs vistos tras v0.6.0) | hecho | `F4-lanzamiento/T-0070-visita-sigue-servicios-al-editar/` |
| T-0069 | 2026-12-13 | F4 | E-05 | perf | P3 | Bundle del frontend de 2,6 MB: code-splitting (aviso de Vite) | pendiente de preparar (/nuevo-prompt) | — |
| T-0068 | 2026-12-13 | F4 | E-05 | bug | P2 | Tests inestables del asistente (`assistant-upload.http.spec.ts`, timeout de 5 s con la suite completa) | pendiente de preparar (/nuevo-prompt) | — |
| T-0067 | 2026-12-13 | F4 | E-05 | security | P3 | P3 de la revisión de v0.6.0: desbloqueo del login, mensaje genérico ICS, límites de `tags` y email del mecánico en la TV (SEC-54) | pendiente de preparar (/nuevo-prompt) | — |
| T-0066 | 2026-12-13 | F4 | E-05 | security | P2 | Baja de empleados y cierre de sesiones (SEC-53) | pendiente de preparar (/nuevo-prompt) | — |
| T-0065 | 2026-12-13 | F4 | E-05 | security | P1 | Fuga de datos de clientes en la TV pública (SEC-52) | pendiente de preparar (/nuevo-prompt) | — |
| T-0064 | 2026-12-12 | F4 | E-07 | security | P1 | Sesión larga con renovación automática y «Recordarme» | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0064-sesion-larga-recordarme/` |
| T-0063 | 2026-12-12 | F4 | E-07 | feature | P2 | ICS: elegir con casillas qué se importa y duplicados robustos | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0063-ics-seleccion-duplicados/` |
| T-0062 | 2026-12-12 | F4 | E-07 | bug | P1 | Asistente: separar varios trabajos y no inventar cliente con «no tengo cliente» | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0062-asistente-trabajos-sin-cliente/` |
| T-0061 | 2026-12-12 | F4 | E-07 | refactor | P2 | Formularios lote 3: ajustes, usuarios, integraciones y resto (cierre de la migración) | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0061-formularios-lote-3/` |
| T-0060 | 2026-12-12 | F4 | E-07 | refactor | P2 | Formularios lote 2: compras, inventario, materiales, proveedores y plantillas (23 formularios + límites en 38 DTO) | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0060-formularios-lote-2/` |
| T-0059 | 2026-12-12 | F4 | E-07 | refactor | P2 | Formularios lote 1: taller diario (20 formularios + límites en 16 DTO) | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0059-formularios-lote-1/` |
| T-0058 | 2026-12-12 | F4 | E-07 | refactor | P1 | Base de formularios RHF + zod, FormField y errores del servidor por campo (pilotos) | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0058-base-formularios/` |
| T-0057 | 2026-12-12 | F4 | E-07 | bug | P1 | Citas: hora vacía = sin hora, límites de texto y error «slots.0.label» | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0057-citas-sin-hora-limites/` |
| T-0056 | 2026-12-12 | F4 | E-07 | bug | P1 | Sesión caducada → volver al login automáticamente | hecho | `F4-lanzamiento/E-07-errores-produccion/T-0056-sesion-caducada-login/` |
| T-0055 | 2026-12-12 | F2 | E-06 | ui | P1 | Vista «Trabajo» de la OT (plana con un servicio, agrupada con General) y totales | hecho | `F2-ui/E-06-detalle-ot/T-0055-vista-trabajo-ot/` |
| T-0054 | 2026-12-10 | F2 | E-06 | feature | P1 | Servicio principal por defecto, líneas «General de la OT» y M.O. sin nombre (backend) | hecho | `F2-ui/E-06-detalle-ot/T-0054-servicio-principal/` |
| T-0053 | 2026-12-10 | F2 | E-06 | ui | P2 | Firma plegable y avisos en amarillo de información que falta en la OT | hecho | `F2-ui/E-06-detalle-ot/T-0053-firma-y-avisos-ot/` |
| T-0052 | 2026-12-10 | F2 | E-06 | ui | P1 | Cabecera compacta de la OT (móvil y escritorio) con «+ información» | hecho | `F2-ui/E-06-detalle-ot/T-0052-cabecera-compacta-ot/` |
| T-0051 | 2026-12-10 | F2 | E-06 | bug | P1 | OT facturada totalmente bloqueada y cierre de fichajes en marcha al facturar | hecho | `F2-ui/E-06-detalle-ot/T-0051-ot-facturada-bloqueo-total/` |
| T-0050 | 2026-12-10 | F2 | E-06 | refactor | P1 | Drawers y diálogos con cierre explícito, «Descartar cambios» e icono ⋮ en toda la app | hecho | `F2-ui/E-06-detalle-ot/T-0050-modales-cierre-seguro/` |
| T-0049 | 2026-12-10 | F2 | E-06 | bug | P1 | Shell móvil fijo (topbar y barra inferior) y drawers pegados al teclado | hecho | `F2-ui/E-06-detalle-ot/T-0049-shell-movil-fijo/` |
| T-0048 | 2026-12-06 | F4 | E-05 | security | P1 | Aplicar la CSP completa en el proxy (resto de SEC-06) | preparado | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0048-csp-completa/` |
| T-0047 | 2026-12-06 | F4 | E-05 | security | P1 | Validación de bodies y roles explícitos en todos los endpoints (SEC-03, SEC-07; absorbe T-0026) | borrador | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0047-validacion-y-roles/` |
| T-0046 | 2026-12-06 | F4 | E-05 | security | P1 | Revalidar y revocar el JWT (SEC-05) | hecho | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0046-revalidar-jwt/` |
| T-0045 | 2026-12-06 | F4 | E-05 | security | P1 | Verificar contra el tenant los ids de las líneas de documentos de compra (SEC-04) | preparado | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0045-fk-cruzadas-lineas/` |
| T-0044 | 2026-12-06 | F4 | E-05 | security | P3 | Arreglos P3 de la revisión de seguridad de v0.5.0 | hecho | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0044-p3-revision-v0-5-0/` |
| T-0043 | 2026-12-06 | F4 | E-05 | chore | P2 | Node LTS en todas las imágenes y dependencias al día (SEC-45) | preparado | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0043-node-lts-dependencias/` |
| T-0042 | 2026-12-06 | F4 | E-05 | security | P0 | Límite de intentos en el login de la app del taller (SEC-02, SEC-14) | hecho | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0042-limite-intentos-login/` |
| T-0041 | 2026-12-06 | F4 | E-05 | bug | P1 | Tests del backend en verde (aislamiento, fecha fija, plantillas y push-http intermitente) | hecho | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0041-tests-backend-en-verde/` |
| T-0040 | 2026-12-06 | F4 | E-05 | chore | P1 | Lint de backend y frontend en verde y herramientas de release | hecho | `F4-lanzamiento/E-05-deuda-v0-5-0/T-0040-lint-en-verde/` |
| T-0039 | 2026-12-05 | F5 | E-04 | security | P2 | Seguridad, regresión y prueba de la PWA en Android, iPhone y dedicada en LAN | hecho | `F5-features/E-04-pwa-por-taller/T-0039-seguridad-dispositivos-pwa/` |
| T-0038 | 2026-12-05 | F5 | E-04 | feature | P2 | Push: frontend (activar, preferencias, clic → pantalla) | hecho | `F5-features/E-04-pwa-por-taller/T-0038-push-frontend/` |
| T-0037 | 2026-12-05 | F5 | E-04 | feature | P2 | Push: backend (VAPID por entorno, suscripciones, preferencias y tres avisos) | hecho | `F5-features/E-04-pwa-por-taller/T-0037-push-backend/` |
| T-0036 | 2026-12-05 | F5 | E-04 | feature | P2 | PWA instalable por taller (manifiesto por clave, service worker, «Instalar app», cámara) | hecho | `F5-features/E-04-pwa-por-taller/T-0036-pwa-instalable/` |
| T-0035 | 2026-12-05 | F5 | E-04 | feature | P2 | Logo del taller (subida, iconos derivados y logo en la app) | hecho | `F5-features/E-04-pwa-por-taller/T-0035-logo-taller/` |
| T-0034 | 2026-12-05 | F5 | E-04 | docs | P2 | Diseñar la PWA por taller (spec, ADR 0008 y riesgos SEC) | hecho | `F5-features/E-04-pwa-por-taller/T-0034-diseno-pwa-por-taller/` |
| T-0033 | 2026-12-05 | F5 | — | feature | P2 | Alerta por tiempo en estado de la OT (límite configurable por estado, primera en la columna y panel de Inicio) | hecho | `F5-features/T-0033-alerta-tiempo-en-estado/` |
| T-0032 | 2026-12-04 | F5 | E-03 | feature | P2 | Asistente: cita de día sin hora | hecho | `F5-features/E-03-citas-dia-sin-hora/T-0032-asistente-cita-sin-hora/` |
| T-0031 | 2026-12-04 | F5 | E-03 | feature | P2 | Frontend de la cita de día sin hora | hecho | `F5-features/E-03-citas-dia-sin-hora/T-0031-frontend-cita-sin-hora/` |
| T-0030 | 2026-12-04 | F5 | E-03 | feature | P2 | Diseño y backend de la cita de día sin hora | hecho | `F5-features/E-03-citas-dia-sin-hora/T-0030-diseno-backend-cita-sin-hora/` |
| T-0029 | 2026-12-04 | F5 | — | feature | P2 | Vehículo temporal con marca y modelo opcionales (selector, citas, órdenes y asistente) | hecho | `F5-features/T-0029-vehiculo-temporal-marca-modelo/` |
| T-0028 | 2026-12-04 | F5 | — | bug | P1 | Hotfix: asistente con la IA caída o saturada (reintento y aviso), 1 h por defecto si falla la estimación, tarjeta tapada en móvil y cierre con aviso | hecho | `F5-features/T-0028-hotfix-asistente-ia-no-disponible/` |
| T-0027b | 2026-12-05 | F5 | — | feature | P2 | Frontend: frase con badges, datos editables y «Parar dictado» que interpreta solo | hecho | `F5-features/T-0027-asistente-datos-extraidos/` (prompt-02) |
| T-0027a | 2026-12-04 | F5 | — | feature | P2 | Backend: datos extraídos de la frase con su posición (`entities`) | hecho | `F5-features/T-0027-asistente-datos-extraidos/` |
| T-0026 | 2026-12-02 | F5 | — | bug | P2 | Los roles RECEPTIONIST y ADMINISTRATION no pueden leer clientes ni vehículos | borrador | `F5-features/T-0026-bug-lectura-clientes-vehiculos/` |
| T-0025 | 2026-12-02 | F5 | E-02 | feature | P2 | Frontend: tarjetas de cita (crear, mover, estado, trabajos y mecánico) | hecho | `F5-features/E-02-asistente-voz/T-0025-frontend-tarjetas-cita/` |
| T-0024 | 2026-12-02 | F5 | E-02 | feature | P2 | Backend: acciones sobre citas existentes (mover, estado, trabajos, mecánico) | hecho | `F5-features/E-02-asistente-voz/T-0024-backend-acciones-citas/` |
| T-0023 | 2026-12-02 | F5 | E-02 | feature | P2 | Backend: crear cita por voz | hecho | `F5-features/E-02-asistente-voz/T-0023-backend-cita-voz/` |
| T-0022 | 2026-12-02 | F5 | E-02 | feature | P1 | Paridad del asistente con el modo manual (back y front); bug de unidades primero | hecho | `F5-features/E-02-asistente-voz/T-0022-paridad-modo-manual/` |
| T-0021 | 2026-12-01 | F4 | — | security | P1 | HTTPS en el taller, con cabeceras de seguridad y CORS estricto (SEC-06) | hecho | `F4-lanzamiento/T-0021-https-taller/` |
| T-0020 | 2026-12-01 | F5 | E-02 | feature | P2 | Seguridad y regresión del asistente de voz | hecho | `F5-features/E-02-asistente-voz/T-0020-seguridad-regresion-asistente-voz/` |
| T-0019b | 2026-12-01 | F5 | E-02 | feature | P2 | Frontend: acciones con IA y bandeja | hecho | `F5-features/E-02-asistente-voz/T-0019-frontend-asistente-voz/` |
| T-0019a | 2026-12-01 | F5 | E-02 | feature | P2 | Frontend: grabadora, borrador y fichajes | hecho | `F5-features/E-02-asistente-voz/T-0019-frontend-asistente-voz/` |
| T-0018b | 2026-12-01 | F5 | E-02 | feature | P2 | Backend: IA, voz a texto y plan | hecho | `F5-features/E-02-asistente-voz/T-0018-backend-asistente-voz/` |
| T-0018a | 2026-12-01 | F5 | E-02 | feature | P2 | Backend: núcleo y fichajes | hecho | `F5-features/E-02-asistente-voz/T-0018-backend-asistente-voz/` |
| T-0017 | 2026-12-01 | F5 | E-02 | docs | P2 | Diseñar el asistente de voz | hecho | `F5-features/E-02-asistente-voz/T-0017-diseno-asistente-voz/` |
| T-0016 | 2026-12-01 | F4 | E-01 | chore | P1 | Altas de taller y scripts de tenant en modo imagen | borrador | `F4-lanzamiento/E-01-plataforma/T-0016-tenant-scripts-imagen/` |
| T-0015 | 2026-11-28 | F4 | E-01 | feature | P1 | Catálogo de versiones en la plataforma | borrador | `F4-lanzamiento/E-01-plataforma/T-0015-catalogo-versiones/` |
| T-0014 | 2026-11-27 | F4 | E-01 | feature | P1 | Licencias: límites, caducidad, renovación, gracia, suspensión y revocación | borrador | `F4-lanzamiento/E-01-plataforma/T-0014-licencias-limites-caducidad/` |
| T-0013 | 2026-11-27 | F4 | E-01 | feature | P1 | Panel del contrato v1: ficha de instancia, alertas, claves y talleres por asignar | hecho | `F4-lanzamiento/E-01-plataforma/T-0013-panel-contrato-v1/` |
| T-0012 | 2026-11-26 | F4 | E-01 | feature | P1 | Contrato v1 con las instancias (registro, heartbeat y estado deseado firmado) | hecho | `F4-lanzamiento/E-01-plataforma/T-0012-contrato-v1-instancias/` |
| T-0011 | 2026-11-26 | F1 | — | security | P2 | Que server.cjs no se caiga con una URI malformada (SEC-22) · hotfix | hecho | `F1-seguridad/T-0011-server-cjs-uri-malformada/` |
| T-0010 | 2026-11-25 | F4 | E-01 | feature | P1 | Despliegues desde la plataforma y vista de actualizaciones | borrador | `F4-lanzamiento/E-01-plataforma/T-0010-despliegues-y-vista-actualizaciones/` |
| T-0009 | 2026-11-25 | F4 | E-01 | feature | P1 | Actualizador en el host | borrador | `F4-lanzamiento/E-01-plataforma/T-0009-actualizador-host/` |
| T-0008 | 2026-11-25 | F4 | E-01 | feature | P1 | Agente de instancia en la app del taller | borrador | `F4-lanzamiento/E-01-plataforma/T-0008-agente-instancia/` |
| T-0007 | 2026-11-25 | F4 | E-01 | chore | P1 | Cadena de releases: imágenes firmadas, release.json y compose de instancia | hecho | `F4-lanzamiento/E-01-plataforma/T-0007-publicacion-releases/` |
| T-0006 | 2026-11-25 | F4 | E-01 | feature | P1 | Planes y features de plan (licencia firmada con features) | hecho | `F4-lanzamiento/E-01-plataforma/T-0006-planes-licencias-limites/` |
| T-0005 | 2026-11-25 | F4 | E-01 | feature | P1 | Clientes, instancias y talleres gestionados (modelo, estados y panel) | hecho | `F4-lanzamiento/E-01-plataforma/T-0005-gestion-instancias/` |
| T-0004 | 2026-11-25 | F4 | E-01 | feature | P1 | Esqueleto de la plataforma | hecho | `F4-lanzamiento/E-01-plataforma/T-0004-esqueleto-plataforma/` |
| T-0003 | 2026-11-25 | F4 | E-01 | docs | P1 | Diseñar la plataforma de gestión de clientes, licencias y actualizaciones | hecho | `F4-lanzamiento/E-01-plataforma/T-0003-diseno-plataforma/` |
| T-0002 | 2026-11-25 | F1 | — | security | P1 | Sacar la clave de la API de matrículas del docker-compose (SEC-13) · hotfix | hecho | `F1-seguridad/T-0002-clave-matricula-fuera-del-compose/` |
| T-0001 | 2026-11-23 | F1 | — | security | P0 | Desactivar el autorregistro y limitar SUPERADMIN a su taller (SEC-01) · hotfix | hecho | `F1-seguridad/T-0001-registro-superadmin/` |
| T-0000 | 2026-11-23 | F0 | — | docs | — | Sistema multiagente: docs, agentes, skills y generadores | hecho | `../decisions/0001-sistema-multiagente.md` |
