# Producto · catálogo de features

Una fila por feature. Al cambiar una feature, actualiza **su fila** (madurez/notas) en la misma tarea.
Madurez: `estable` · `parcial` (le falta algo conocido) · `experimental` · `stub` (solo UI o solo modelo).
Back = `apps/backend/src/<x>` · Front = `apps/frontend/src/features/<x>`. Rutas exactas: `_generated/frontend-map.md`.

| ID | Feature | Qué permite | Back | Front | Madurez · notas |
|---|---|---|---|---|---|
| F-AUTH | Acceso y sesión | Login JWT, aislamiento por tenant | auth, me, tenants | auth | estable · registro público desactivado (404 salvo `ALLOW_PUBLIC_SIGNUP` en desarrollo); altas por script (T-0001) |
| F-USERS | Usuarios y roles | Gestión de usuarios y asignables | users | users | estable |
| F-SAAS | Funciones por tenant | Activar búsqueda por matrícula por taller | — (scripts `prisma/scripts/`) | — | sustituido por scripts hasta F-PLATFORM (`pnpm tenant:features`, `deployment-vps.md` §5.1); `/admin/*` eliminado en T-0001 |
| F-PLATFORM | Plataforma | App aparte (ADR 0003): alta, configuración, suspensión y actualizaciones de todos los clientes (SaaS y dedicados); vista de actualizaciones en la app del taller | `apps/platform-api` | `apps/platform-web` + settings (plan y actualizaciones) | **esqueleto hecho** en T-0004: acceso del equipo (OWNER/SUPPORT) con contraseña + TOTP, sesiones revocables, `/equipo` y `/auditoria`, compose propio (`docs/architecture/platform.md`) · **T-0005**: clientes, instancias (SaaS y dedicadas) y talleres gestionados con estados, borrado lógico, token de registro y código de activación de un solo uso (`/clientes`, `/instancias`); aún sin hablar con las instancias · **T-0012**: contrato `/v1` con las instancias (registro con token de un solo uso y adopción de talleres, latido y estado deseado firmado EdDSA, rotación y revocación de clave, alertas, host público separado) y sus endpoints en el panel · **T-0013**: panel del contrato v1 (ficha de instancia con estado, "Sin contacto", alertas y acciones de clave; talleres "Por asignar"; ficha de taller con uso informado; Inicio con instancias sin contacto y alertas abiertas); aún no hay agente en la app del taller (T-0008a) · **T-0006**: planes (`/planes`, `BASE` y `COMPLETO` sembrados, plan predeterminado para la licencia automática) y licencia por taller SaaS o por dedicada con sobrescrituras de features; las features efectivas van firmadas en `license` del estado deseado (límites guardados, se aplican en T-0014) · **T-0007**: cadena de releases (`release-chain.md`): imágenes `taller-backend`/`frontend`/`migrate` firmadas con cosign en GHCR privado, `release.json` firmado (también como artefacto OCI), compose de instancia y `deploy.sh --image-tag`; **mecanismo hecho, publicación real pendiente de los pasos manuales** (runner, clave cosign y token de GHCR); falta el catálogo en la plataforma (T-0015) y el updater (T-0009) · diseño en T-0003 (ADR 0004) |
| F-DASH | Dashboard | 24 widgets configurables por usuario | dashboard | dashboard | estable |
| F-CUST | Clientes | Listado, alta, ficha con vehículos y OT | customers | customers | estable · fichero suelto `customers/Untitled` |
| F-VEH | Vehículos | Listado, ficha, alta con autocompletado | vehicles | vehicles | estable |
| F-PLATE | Búsqueda por matrícula | Autocompletar vehículo vía API externa | vehicles (lookupPlate) | vehicles | estable · doble interruptor: proveedor (`pnpm tenant:features`) + taller (Integraciones); necesita `PLATE_LOOKUP_PROVIDER` y `PLATE_LOOKUP_API_KEY` en el entorno (en producción, desde T-0002) |
| F-APPT | Citas | Crear, anular, no presentado, separar trabajos, recepcionar (crea OT) | appointments | appointments | estable · `convert-to-work-order` @deprecated sin uso; estado CONFIRMED sin uso |
| F-AGENDA | Agenda | Calendario con citas y eventos internos | agenda, appointments | schedule, agenda | estable · `backend/src/schedule` muerto (@deprecated, no registrado) |
| F-CAP | Capacidad y elevadores | Modos de agenda, elevadores, sugerencia de hueco, conflictos | capacity | planning | estable (rediseño nov-2026) |
| F-PLAN | Planificación (slots) | Planificar, partir, iniciar/pausar/terminar slots; bandeja "por organizar" | work-slots | planning, schedule | parcial · `POST work-slots/:id/auto-place` sin uso |
| F-TODAY | Vista Hoy | Plan del día por mecánico/elevador, autoplanificación, "Mis trabajos" | shop-day | workflow (today) | parcial · pestaña "Taller" oculta (`SHOW_SHOP_MODE=false`) |
| F-WF | Workflow OT | Kanban/lista, columnas configurables, prefs de tarjeta por usuario | work-orders/workflow, users | workflow, workOrders | estable |
| F-WO | Órdenes de trabajo | Detalle, 8 estados, historial, etiquetas, entrada/salida, borrado | work-orders | workOrders | estable · varios endpoints sin @Roles (ver flags) |
| F-SIGN | Consentimiento y firma | Firma del cliente en canvas | work-orders (consent) | workOrders | estable · captura HARDWARE solo modelada |
| F-SRV | Servicios y mano de obra | Trabajos de la OT, MO por mecánico, plantillas | work-order-services, service-templates | workOrderServices, serviceTemplates | estable |
| F-EST | Estimación IA | Horas por trabajo desde historial + IA (Gemini / OpenAI-compatible) | estimations | estimations | experimental · proveedores en `src/ai/` (T-0018b); el caso de uso sigue en `estimations` |
| F-VOICE | Asistente de voz | Dictar fichajes, mano de obra, material y crear OT; borrador con confirmación y aprobación de ADMIN | assistant, ai | assistant | parcial · diseño en T-0017 · **T-0018a**: núcleo en backend sin interfaz: borradores por texto (`/assistant/*`), analizador de fichajes sin IA y normalizador de matrículas habladas, resolución de matrícula, OT y trabajo, matriz de roles, aprobación (máquina de estados), concurrencia, caducidad a 30 días con cron, limitador (10/min, 200/día por usuario, 1.000/día por taller), ajustes (`/assistant/settings`) y `tenant:features --voice-ai`; MO, material y crear OT salen "Disponible próximamente" · **T-0018b**: LLM con la IA del taller (`src/ai/`), voz a texto en la nube (Groq, OpenAI, Gemini), MO, material y crear OT con aprobación, gating `voiceAi` y feature en la plataforma; sin interfaz · **T-0019a**: interfaz de fichajes: botón de micrófono (barra superior, flotante en móvil y ficha de OT), grabadora de 60 s o dictado del navegador, siempre con texto; borrador con tarjeta de fichaje, dudas y bloqueos; degradación sin HTTPS, sin plan o sin clave; Ajustes > Asistente con aviso de privacidad · **T-0019b**: tarjetas editables de MO, material y crear OT, «Volver a hablar», bandeja `/asistente` y `/asistente/por-aprobar` con aprobación de ADMIN y contador en el menú · citas por voz planificadas (D-140, E-02 T-0023 a T-0025) · básico (navegador + fichajes) para todos; IA como feature de plan `voiceAi` (E-02) |
| F-TIME | Fichajes | Iniciar/parar, correcciones, historial, PDF | time-entries | timeEntries | estable · menú dice "Ticajes" (¿errata?) |
| F-INSP | Inspecciones | Plantillas por secciones; inspección de OT/servicio | inspections | inspectionTemplates, workOrderInspections | estable |
| F-PARTS | Piezas de la OT | Piezas/placeholder, efecto en stock, resumen de compras | work-order-parts | workOrderParts | estable |
| F-INV | Inventario | Materiales, neumáticos, movimientos, stock bajo, categorías, PVP | inventory, materials | inventory, materials | estable |
| F-SHELF | Estanterías | Estantería por OT para sus piezas | shelves | shelves | parcial · `POST shelf/pickup-note` sin uso; usa modelos legacy Staging* |
| F-SUP | Proveedores | Ficha y productos de proveedor | suppliers | suppliers | estable |
| F-PROC | Compras | Solicitudes → pedidos → albaranes; numeración | purchase-requests, purchase-orders, goods-receipts, procurement | purchaseRequests, purchaseOrders, goodsReceipts | estable |
| F-SINV | Facturas de proveedor | Registro y conciliación con albaranes | supplier-invoices | supplierInvoices | estable |
| F-SRET | Devoluciones y rectificativas proveedor | Devoluciones y rectificativas | supplier-returns, supplier-rectification-invoices | supplierReturns, supplierRectificationInvoices | parcial · solo listados, sin detalle |
| F-DOCS | Documentos de venta | Órdenes de reparación y facturas de cliente | work-orders (invoice) | documents | parcial · presupuestos y rectificativas = "Próximamente"; sin PDF de OT/factura |
| F-TV | Pantallas TV | Pantalla pública por token con el día del taller | display-screens | tv | estable · decisiones de diseño en ADR/memoria del usuario |
| F-CAL | Integración calendario | Importar de iCloud (CalDAV/ICS) con vista previa | calendar-integrations | calendarIntegrations | parcial · solo migración puntual; sync periódica retirada a legacy/ |
| F-CFG | Ajustes del taller | Empresa, apariencia, marca | settings | settings | estable |
| F-MAINT | Mantenimiento de datos | Impacto de borrado, borrado forzado, purga | maintenance | maintenance | estable (nov-2026) |

## Deuda funcional conocida

- Modelos legacy aún en uso: `WorkshopBoardDay`, `StagingSlot`, `WorkOrderStagingAssignment` (leídos por shelves, workflow, shop-day).
- `pdfkit` en `apps/frontend/package.json` sin uso.
- Código retirado en `legacy/` (no compila, solo referencia).
