# Modelos de despliegue: SaaS y dedicado

**Decisión clave del producto** (ADR 0002). Todo desarrollo tiene que funcionar en los dos modelos.

| | **SaaS** (nube propia) | **Dedicado** (instancia de un cliente) |
|---|---|---|
| Dónde | Dominio propio, servidor controlado por el proveedor | Servidor o dominio del cliente, o un PC local del taller (LAN) |
| Tenants | Muchos | Normalmente 1 (o pocos: grupo de talleres) |
| Alta de talleres | Hoy, por script; después, desde la plataforma; en el futuro, web pública + pagos → plataforma | Por script del instalador; después, desde la plataforma |
| Pagos / suscripción | Futuro: vinculados al tenant | No aplica (licencia o contrato aparte) |
| Plataforma (ADR 0003) | Gestiona la instancia SaaS y sus tenants | Gestiona la instancia (alta, features, suspensión, versión). La plataforma no se instala en el cliente |
| Actualizaciones | El proveedor las lanza desde la plataforma | La plataforma ofrece la versión y el SUPERADMIN la aplica desde la vista de actualizaciones; puede ir varias versiones por detrás |
| Integraciones externas (IA, matrícula, iCloud) | Activas según el plan | Opcionales; con la instalación offline deben degradarse sin romper nada |
| TLS / dominio | Dominio propio + certificado | Dominio del cliente, o LAN con HTTP o certificado propio |
| Backups | Los hace el proveedor | Instalador o cliente (`scripts/production/backup-db.sh`) |

## Principios (reglas de desarrollo)

1. **Un solo código, una sola imagen.** Nada de forks ni ramas por cliente. Las diferencias entre instalaciones son **configuración** (variables de entorno), **ajustes del tenant** (`TenantSettings`, apariencia) o **feature flags**.
2. **Modo de despliegue explícito**: `DEPLOYMENT_MODE=saas|dedicated` (a implementar). Lo que solo existe en SaaS (autorregistro, pagos, panel multi-tenant) se activa por modo o por flag, nunca por `if (dominio === …)`.
3. **Cero URLs, dominios u orígenes en el código.** Todo va por entorno (`CORS_ALLOWED_ORIGINS`, `APP_DOMAIN`, `VITE_API_BASE_URL`…). El frontend usa `/api` relativo en producción (ya es así: `shared/config/env.ts`).
4. **Multi-tenant siempre**, aunque haya un solo tenant: el código no da por hecho que hay uno solo.
5. **Migraciones encadenadas y aditivas.** Una instancia dedicada tiene que poder saltar de cualquier versión soportada a la última con `prisma migrate deploy`. Nunca se aplastan ni se editan migraciones publicadas.
6. **Secretos por instalación**: se generan en cada instalación, sin valores por defecto que funcionen en producción.
7. **Funcionar sin internet**: con las integraciones externas desactivadas o caídas, la app sigue operativa y lo indica en la UI.
8. **Comunicación con la plataforma explícita y mínima.** La instancia solo intercambia con la plataforma lo que esté documentado en el contrato (versión, estado, features, suspensión y actualizaciones), nunca datos de negocio de los talleres. Si la plataforma no responde, la instancia sigue funcionando con el último estado conocido.
9. **La app del taller no tiene usuarios de plataforma.** SUPERADMIN es el usuario principal de cada taller y está limitado a su tenant (ADR 0003).

## Estado actual (2026-11-24)

- Despliegue: `docker-compose.prod.yml` construye las imágenes **en el servidor** a partir de un tag git (VPS Arsys, `deployment-vps.md`). Sirve para SaaS. Para instancias dedicadas conviene publicar **imágenes versionadas** en un registro, para que el cliente no necesite el código.
- Configuración ya por entorno: BD, JWT, CORS y dominio. CORS admite IPs privadas por defecto: útil en una instalación LAN, pero en SaaS debería ser estricto según el modo.
- No existen todavía `DEPLOYMENT_MODE`, la plataforma, la desactivación del autorregistro (T-0001) ni un instalador para instancias dedicadas.

## Pendiente en el roadmap (F4)

`DEPLOYMENT_MODE` y flags · épica de la plataforma y las actualizaciones (`product/roadmap.md` F4.1) · imágenes en un registro (p. ej. GHCR) · script de instalación para instancias dedicadas (genera secretos y `.env`, levanta compose, crea el tenant y su admin) · política de versiones soportadas (p. ej. N-2) · guía de instalación para el cliente · TLS en los dos modos.

## Preguntas abiertas para el usuario

- Dedicado en un PC local: ¿Docker Desktop basta o hará falta un instalador nativo?
- ¿Las instancias dedicadas deben comprobar una licencia? (encaja con el registro de la instancia en la plataforma)
- Actualizaciones de las dedicadas: decidido que se lanzan desde la vista de la app con la versión que ofrece la plataforma (ADR 0003). Falta decidir si el proveedor puede forzarlas y qué periodo de gracia hay sin conexión.
