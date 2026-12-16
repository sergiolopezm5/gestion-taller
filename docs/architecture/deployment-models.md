# Modelos de despliegue: SaaS y dedicado

**Decisión clave del producto** (ADR 0002). Todo desarrollo tiene que funcionar en los dos modelos.

| | **SaaS** (nube propia) | **Dedicado** (instancia de un cliente) |
|---|---|---|
| Dónde | Dominio propio, servidor controlado por el proveedor | Servidor o dominio del cliente, o un PC local del taller (LAN) |
| Tenants | Muchos | Normalmente 1 (o pocos: grupo de talleres) |
| Alta de talleres | Hoy, por script (`tenant:*`). Ya se dan de alta en la plataforma (T-0005, taller `PENDING` + código de activación); la instancia los creará cuando exista el agente (T-0008a). En el futuro, web pública + pagos → plataforma | Por script del instalador; la plataforma ya registra la instancia dedicada y su token de registro (T-0005), que usará el agente (T-0008a) |
| Pagos / suscripción | Futuro: vinculados al tenant | No aplica (licencia o contrato aparte) |
| Plataforma (ADR 0003) | Gestiona la instancia SaaS y sus tenants | Gestiona la instancia (alta, features, suspensión, versión). La plataforma no se instala en el cliente |
| Actualizaciones | El proveedor las lanza desde la plataforma | La plataforma asigna la versión objetivo y el SUPERADMIN la aplica desde la vista de actualizaciones en un plazo (7 días); si vence, la aplica sola el `updater` en la ventana nocturna; el proveedor puede forzarla. Soporte N-2 (D-022, D-023, D-033, ADR 0004) |
| Licencia | Por taller, firmada por la plataforma (`tenants[].license`: plan + features efectivas, T-0006) | Por instancia, firmada por la plataforma (`license` arriba, T-0006); sin contacto: aviso a los 7 días y solo lectura a los 30 (D-021, ADR 0004) |
| Integraciones externas (IA, matrícula, fluidos, iCloud) | Activas según el plan | Opcionales; con la instalación offline deben degradarse sin romper nada |
| TLS / dominio | Dominio propio + certificado automático (`TALLER_TLS_MODE=auto`) | Dominio del cliente (`auto`), LAN con CA interna de Caddy (`internal`), detrás del proxy TLS del cliente (`external`) o HTTP sin micrófono (`off`). Proxy Caddy único, mismo código (T-0021, `deployment-vps.md` §10) |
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

- Despliegue: `docker-compose.prod.yml` construye las imágenes **en el servidor** a partir de un tag git (VPS Arsys, `deployment-vps.md`). Sirve para SaaS.
- **Imágenes en registro (T-0007)**: la cadena de releases ([`release-chain.md`](release-chain.md)) publica `taller-backend`, `taller-frontend` y `taller-migrate` firmadas (cosign) en GHCR privado, más un `release.json` firmado, para que una instancia no necesite el código. Existe el mecanismo; la primera publicación real depende de los pasos manuales de esa guía.
- Configuración ya por entorno: BD, JWT, CORS, dominio, modo de TLS (`TALLER_TLS_MODE`, T-0021) y sesión (`SESSION_*`, T-0064: duraciones, `SESSION_COOKIE_SECURE=auto|true|false` y `SESSION_COOKIE_PATH`, sin `Domain` en la cookie; ver `deployment-vps.md` §3 y ADR 0010). CORS es estricto en los compose de producción e instancia (`CORS_ALLOW_PRIVATE_NETWORKS=false`): solo los orígenes de `CORS_ALLOWED_ORIGINS`. Una dedicada en LAN que entra por IP privada cambiante puede poner el flag a `true`; sin variable (desarrollo) se admiten `localhost` y las IP privadas.
- No existen todavía `DEPLOYMENT_MODE`, la plataforma, la desactivación del autorregistro (T-0001) ni un instalador para instancias dedicadas.

## Registro de instancias (T-0012)

Una instancia (SaaS o dedicada) se enlaza con la plataforma por el contrato `/v1` ([`platform-contract.md`](platform-contract.md)): el equipo da de alta la instancia en el panel, entrega **una vez** el token de registro (72 h), y la instancia lo canjea en `POST /v1/register` por su `instanceId` y su clave. La instancia inicia siempre la conexión (pull); el host público de `/v1` no tiene lista blanca de IP. Los talleres que ya existen se **adoptan** en ese registro con un `adoptionId` aleatorio; la plataforma devuelve su `platformRef` y el equipo los asigna a un cliente desde el panel. La SaaS nace `ACTIVE` y sin clave: el OWNER emite su token de registro con "Revocar clave". La clave se rota o revoca desde el panel (OWNER, con TOTP reciente).

## Compose de instancia (T-0007)

`docker-compose.instance.yml` es el compose de una instancia (cliente o VPS propio): **solo imágenes de release, sin `build:` ni rutas del repo**. Servicios `postgres` (fijado por digest), `migrate` (`restart: "no"`), `backend` y `frontend` (nginx dentro de la imagen, con el único puerto publicado: `HTTP_PORT`), con healthchecks. Usa los mismos nombres de servicio y el volumen `postgres_data` que producción, para pasar el VPS a imágenes sin mover datos. Deja comentado el hueco del `updater` y su proxy de socket (T-0009).

- Las imágenes llegan por `TALLER_BACKEND_IMAGE`, `TALLER_FRONTEND_IMAGE` y `TALLER_MIGRATE_IMAGE` (`repo@sha256:…`). Las rellena `deploy.sh --image-tag` en `.env.images` tras verificar la firma; vacías, `docker compose config` falla a propósito.
- **`.env.instance.example`** es la plantilla del `.env` de la instancia: solo valores `CAMBIAR_*` (más `COMPOSE_PROJECT_NAME`, `HTTP_PORT` y las variables de `x-backend-env`). Las imágenes `backend` y `migrate` se niegan a arrancar con un `CAMBIAR*` (D-085), y `deploy.sh` también aborta.
- El proxy (Caddy, T-0021) y el nginx de la imagen frontend no exponen `/api/health` ni `/api/internal/` (404): la versión solo se ve por la red interna (D-080). El backend informa `{ status, version }` en `GET /health`.
- Uso en el VPS: `deployment-vps.md` §12. Cómo se verifican y publican: `release-chain.md`.


## Variables de las integraciones de fluidos (T-0071)

Fluidos por matrícula (E-08, D-413) usa endpoints públicos sin contrato. Todo va por entorno y vacío por defecto en los tres compose y en `.env.prod.example` / `.env.instance.example`; un proveedor sin URL queda desactivado y la consulta responde «fuente no disponible» sin red. Además hace falta el plan (`fluidsLookupAllowed`, `pnpm tenant:features --fluids-lookup on` o la feature `fluidsLookup` del contrato) y que el taller no lo haya apagado (`fluidsLookupEnabled`).

| Variable | Para qué |
|---|---|
| `FLUIDS_CASTROL_BASE_URL` | Base del API del buscador de Castrol (`…/oil-selector-experience-api/api/v1`) |
| `FLUIDS_TOTAL_BASE_URL` | Origen de la app de TotalEnergies/ELF (las rutas `/api/lubadvisor/…` cuelgan de aquí). **Dejar las tres `FLUIDS_TOTAL_*` sin definir** mientras `equipment` dé 403 desde el servidor (WAF): solo listaría variantes que fallan al elegirlas y enviaría la matrícula sin obtener nada (SEC-61, D-472) |
| `FLUIDS_TOTAL_SITE_URL` | URL del sitio que pide el token anónimo (`…/ELFSPAIN`) |
| `FLUIDS_TOTAL_CONFIGURATION` | Configuración del sitio (cabecera `X-Configuration`) |
| `FLUIDS_MOTUL_GATEWAY_URL` | Origen del API de Motul (`https://gateway-apim.motul.com`; búsqueda por matrícula en `/oil-advisor/search-license-plate`). Hacen falta las dos `FLUIDS_MOTUL_*`; vacías = Motul desactivado, sin red. Motul tiene un límite diario de búsquedas por matrícula por IP, compartido por todos los talleres de la instancia: tras un 403 o 429 se enfría 6 h y cada taller tiene 20 búsquedas por matrícula en 24 h (T-0088) |
| `FLUIDS_MOTUL_SITE_URL` | Origen de la web de Motul (`https://www.motul.com`); la recomendación se lee de `/es-ES/lubricants/recommendations/{id}` (`__NEXT_DATA__`) |
| `FLUIDS_SHELL_BASE_URL` | Base del API de Shell (`…/oats/shell-lmc-es`, ver `.env.prod.example`; búsqueda por matrícula en `vrm_search`, detalle en `equipment/{id}`). Vacía = Shell desactivado, sin red. Sin tope diario (D-492); tras 403 o 429 se enfría 6 h (SEC-55) |
| `FLUIDS_ENI_API_URL` | Origen de la API GraphQL de Olyslager (Eni), https, sin credenciales, query ni hash. Vacía = Eni desactivada, sin red. Solo se ofrece si Castrol también está configurado (la matrícula se busca en Castrol; a Eni solo llega el id del vehículo) (T-0090) |
| `FLUIDS_ENI_CUSTOMER` | Cliente de Olyslager (cabecera `x-oly-customer`); lo copia cada instalación a su `.env`, nunca al repositorio |
| `FLUIDS_ENI_SUBSCRIPTION_KEY` | Clave de suscripción de la web de Eni (cabecera `x-oly-subscription`); secreta y compartida por todos los talleres de la instancia (SEC-63, D-496). Tras 401/403/429 se enfría 6 h; tope de 20 fichas por taller y día (D-501) |
| `FLUIDS_USER_AGENT` | `User-Agent` genérico de las peticiones (sin datos del taller) |
| `FLUIDS_IADA_URL` | Endpoint del buscador de IADA (POST form-urlencoded; marca → modelo → tipo → recomendación). Vacía = IADA desactivada: el cruce de `select` responde `UNAVAILABLE` y los selectores manuales, `UNAVAILABLE` sin red |
| `FLUIDS_IADA_REFERER` | Cabecera `Referer` fija (la página del buscador de IADA); opcional |
| `FLUIDS_IADA_SITE_URL` | Origen exacto del sitio de IADA (`https://` + host, sin barra final, ruta, puerto ni credenciales; si no, se ignora). Solo se reconocen los productos `<origen>/product/<slug>/`: de ahí sale el slug que se guarda (enlace a la ficha del producto) y el `og:image` del bote. Vacía = productos de IADA sin enlace ni imagen (D-473) |
| `FLUIDS_IMAGE_HOSTS` | Hosts exactos (sin comodines, separados por comas) de los que el servidor descarga imágenes de botes. Vacía = imágenes desactivadas, sin llamadas de red. Esperados según las muestras de E-08: `castrol.com`, `www.castrol.com` (Castrol, `packartUrl`) y `total-cdn-lmdb.afineo.io` (CDN de TotalEnergies, `packshot`); el de IADA es el host del `og:image` (`www.iada.es`); el de Motul, `azupim01.motul.com` (`pictureUrl`, T-0088). Si la fuente redirige (Castrol `castrol.com` → `www.castrol.com`), el host de destino también tiene que estar en la lista: si no, la imagen no se sirve, pero tampoco se marca como inexistente, y añadirlo surte efecto al momento (T-0085, D-467). Entradas `host/ruta/` (T-0089, D-490): la URL, y cada redirección, debe quedar bajo el prefijo por segmentos; Shell: `s3.amazonaws.com/oats.packshots/`; Eni: `cdn-oly-moa-customer-prod.azureedge.net/<prefijo del cliente>/` (T-0090, D-503). Los hosts compartidos sin ruta (`s3.amazonaws.com`, `*.s3.amazonaws.com`, `storage.googleapis.com`, `*.blob.core.windows.net`) se ignoran con aviso (D-494) |

## Pendiente en el roadmap (F4)

`DEPLOYMENT_MODE` y flags · épica de la plataforma y las actualizaciones (`product/roadmap.md` F4.1) · ~~imágenes en un registro (p. ej. GHCR)~~ (T-0007: mecanismo hecho) · script de instalación para instancias dedicadas (genera secretos y `.env`, levanta compose, crea el tenant y su admin) · política de versiones soportadas (p. ej. N-2) · guía de instalación para el cliente · ~~TLS en los dos modos~~ (T-0021).

## Preguntas resueltas (T-0003, [ADR 0004](../decisions/0004-plataforma-contrato-licencias-actualizaciones.md))

- **Dedicado en un PC local:** Docker Desktop (Windows/macOS) está soportado, además de Linux con Docker Engine. Las limitaciones y su mitigación están en el ADR 0004 §3 (D-027). El instalador es F4.3.
- **Licencia en dedicadas:** sí. Es una licencia por instancia firmada por la plataforma; en `dedicated`, sin licencia válida la app queda en solo lectura (D-018, D-042).
- **Actualizaciones de las dedicadas:** el SUPERADMIN las aplica dentro de un plazo; si vence, se aplican solas en la ventana nocturna, y el proveedor puede forzarlas (D-022, D-033).
- **Sin conexión:** aviso desde el día 7 y solo lectura a los 30. Licencia caducada: 15 días de gracia (D-021).
