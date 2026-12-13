# Producto · roadmap por fases

Cada fase tiene carpeta en `docs/work/<fase>/`. Las tareas se crean con `/nuevo-prompt` y se registran en `docs/work/INDEX.md`. Orden = prioridad. Las propuestas que vienen de las auditorías del 2026-11-23 se marcan como (auditoría).

## F0-sistema · Sistema multiagente ✅ 2026-11-23

Documentación, agentes, skills, generadores, flujo de ramas, registro de decisiones y changelog. Ver ADR 0001, 0002 y 0003.

## F1-seguridad · Seguridad y base de tests (bloquea el lanzamiento a clientes)

1. SEC-01 Registro público crea SUPERADMIN y da acceso a `/admin` de todos los tenants → T-0001 (preparado)
2. SEC-02 Rate limiting en auth + nginx
3. SEC-03 `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`) + DTO de auth y time-entries
4. Infraestructura de tests de integración (Postgres de test, fixtures de 2 tenants) + tests de aislamiento → base para todo lo demás
5. SEC-04 FK cruzadas en líneas de documentos
6. SEC-07 Revisión de `@Roles` en work-orders, time-entries y dashboard
7. SEC-05 Revalidar usuario/rol en JWT (o tokens cortos con refresh)
8. CI en GitHub Actions: lint + build + test + `docs --check`

## F2-ui · UI/UX unificada

1. Componentes base: `StatusBadge`, `DataList`, `FormField`, `SectionHeader`, escala tipográfica y **sistema de toasts** (aprobado el 2026-11-24)
2. Migrar los 10 ficheros con más colores de paleta a tokens
3. Tablas nativas → `DataList`/`ui/table`; overlays → `FormModal`/`AdaptiveDrawer`; `window.*` → `useAppAlert`
4. Estados de carga, vacío y error unificados; formatters únicos (fecha es-ES)
5. Copy: ~~"Ticajes" → "Fichajes"~~ (hecho en T-0055), tildes, "Dashboard" → "Inicio" y "Workflow" → "Tablero" (decidido el 2026-11-24)
6. Front: manejo global de 401, `queryKeys` obligatorios, hooks por feature
7. Vitest + Testing Library para `shared/`

## F3-refactor · Backend limpio

1. Extraer `ensure*` compartidos a `procurement/`, quitar el `toDecimal` duplicado
2. Partir los servicios de más de 1000 líneas (`lib/` puros con tests)
3. DTOs inline → `dto/`, pipe común; borrar código muerto (`schedule/`, `me.controller.ts`, `auth/tenant.guard.ts`, `Untitled`, `tsdav`)
4. Filtro global de excepciones + logging de peticiones/auditoría
5. ~~Partir `service-card.tsx`~~ (hecho en T-0055) y los ficheros front de más de 600 líneas que queden (7 en `design-system.md`)

## F4-lanzamiento · Preparación para clientes (SaaS + dedicado)

1. **Épica F-PLATFORM: plataforma y actualizaciones** (ADR 0003). Se puede adelantar en cuanto se cierre T-0001. Partición orientativa; la fija `/nuevo-prompt`:
   1. Diseño: contrato entre la plataforma y la instancia, modelo de comunicación, actualizador y seguridad (feature-analyst + ADR)
   2. Esqueleto de `apps/platform-api` y `apps/platform-web`: BD propia, login del equipo, despliegue en su dominio
   3. Gestión de clientes: alta, configuración, features y suspensión de tenants e instancias
   4. Publicación de releases: imágenes versionadas en un registro y notas desde `CHANGELOG.md`
   5. Agente de instancia en la app del taller: registro, estado deseado, funcionamiento sin conexión
   6. Actualizador en el host (backup → imagen → `migrate deploy` → vuelta atrás) y vista de actualizaciones con novedades para el SUPERADMIN
2. `DEPLOYMENT_MODE=saas|dedicated` + feature flags; TLS + cabeceras de seguridad (SEC-06); CORS estricto en SaaS
3. Empaquetado para instancias dedicadas: imágenes versionadas en un registro, script de instalación y guía para el cliente, y política de versiones soportadas
4. Claves de cifrado obligatorias (SEC-08), SSRF (SEC-09/10)
5. Playwright: smoke de los flujos críticos
6. Backups verificados, monitorización y logs de errores
7. Onboarding: datos iniciales por tenant, documentación para el usuario

## F5-features · Backlog funcional (evaluar con `feature-analyst` antes de planificar)

- **Asistente de voz (E-02)**, prioridad sobre el resto de la plataforma (D-090); depende de HTTPS (T-0021); citas por voz en la v1 (D-140)
- **E-04 · App instalable por taller (PWA, logo y avisos push)**, diseñada en T-0034 (D-237 a D-270); sin código aún
- **Web pública + pagos + autorregistro de talleres** (SaaS), con la suscripción vinculada al tenant. El alta pasa por la plataforma, que provisiona el tenant. Depende de F-PLATFORM
- Presupuestos con aprobación del cliente (hay pantalla "Próximamente" y estado `PENDING_APPROVAL`)
- Facturas rectificativas de cliente
- PDF de OT y de factura
- Detalle de devoluciones y rectificativas de proveedor
- Sincronización continua de calendario
- Firma con dispositivo hardware
- Pestaña "Taller" de la vista Hoy (`SHOW_SHOP_MODE`)
- Modo oscuro de la app
