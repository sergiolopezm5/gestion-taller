# 0008 · PWA por taller (logo, instalación, service worker y push)

**Fecha:** 2026-12-05 · **Estado:** aceptada (T-0034, épica E-04; D-237 a D-245 y D-246 a D-270; revisada por `security`: APTO CON CAMBIOS, incorporados) · **Spec:** [`docs/work/F5-features/E-04-pwa-por-taller/spec.md`](../work/F5-features/E-04-pwa-por-taller/spec.md)

## Contexto
- La app del taller es una SPA (React + Vite) servida en **un solo origen** para todos los talleres SaaS. Las dedicadas usan su propio origen, a veces en LAN con la CA interna de Caddy (`TALLER_TLS_MODE=internal`).
- El login es **genérico**: antes de entrar no se sabe de qué taller es el usuario. El JWT va en `localStorage` (`shared/lib/storage.ts`), así que el navegador no lo envía al pedir el manifiesto, los iconos ni un `<img>`.
- Hoy `index.html` no tiene manifiesto ni iconos. `server.cjs` y el nginx de la imagen no ponen cabeceras de caché. Caddy bloquea la cámara (`camera=()`).
- El taller quiere instalar la app en el móvil con **su nombre y su logo**, y recibir **avisos push** (D-238, D-239). Un usuario pertenece a un solo taller.
- Restricciones: un solo código para SaaS y dedicadas, sin dominios en el código e integraciones externas opcionales (ADR 0002, regla 10); migraciones aditivas; `tenantId` solo del JWT.

## Decisión
1. **Manifiesto dinámico por taller en una ruta pública por clave** (D-237): `GET /api/public/pwa/<appKey>/manifest.webmanifest`. `appKey` son 24 caracteres base64url de `crypto.randomBytes(18)` y vive en la tabla nueva `TenantBranding` (D-246, D-247). El front la recibe en `GET /settings/appearance` (D-248) y enlaza el manifiesto por JS **solo con la sesión iniciada**, o en modo app con la marca guardada (D-251). `id` = `/app/<TenantBranding.id>`, `start_url` = `/?source=pwa&k=<appKey>` y `scope` = `/` (D-249).
2. **Logo en la BD**, re-codificado con `sharp` a PNG sin metadatos, con los iconos derivados (192, 512, maskable, Apple 180 y favicon) guardados en `TenantBranding`:
   - Solo PNG, JPEG y WebP (D-268) de ≤ 2 MB, nunca SVG.
   - Antes de decodificar se comprueban el tipo, la firma y el formato; luego hay una sola decodificación a ≤ 1024 px, con semáforo y limitador (D-252, D-253).
   - Se sirve por URLs versionadas: `/public/pwa/:key/…` en la app y `/display/:token/logo.png` en la TV, con su token. `companyLogoUrl` queda obsoleta (D-254).
3. **Service worker** con `vite-plugin-pwa` (`injectManifest`, Workbox). Precachea solo los estáticos con hash y `offline.html`. La navegación va siempre por la red, y `/api` y `/tv/*` no se tocan. El aviso de versión nueva es con confirmación (D-255). Cabeceras de caché en `server.cjs` **y** en `docker/images/nginx.conf`. En Caddy, `camera=(self)` y `manifest-src` (D-256).
4. **Push con `web-push` y VAPID por entorno**, opcional (D-243, D-257): sin las tres variables, desactivado y oculto.
   - Suscripciones con el `endpoint` único y reasignable **solo con las mismas claves** (D-258, D-270), y preferencias por usuario y aviso.
   - Lista blanca de hosts del `endpoint` contra la SSRF, sin `proxy` ni redirecciones (D-259).
   - Envío tras el commit sin bloquear, con `topic` opaco (D-260). Textos genéricos (D-244) y `url` interna validada con `safeInternalPath`.
   - Cron de la alerta de tiempo: una vez por cruce y solo en horario (D-262, D-267).
   - Limpieza de suscripciones: solo con «Cerrar sesión» explícito, nunca al caducar el JWT (D-263, D-269).

## Consecuencias
- (+) El mismo mecanismo en SaaS, en dedicadas con dominio y en LAN. Sin DNS, sin certificado comodín y sin piezas nuevas de infraestructura.
- (+) El logo y los iconos entran en los backups de la BD (`backup-db.sh`). No hay volumen ni almacenamiento externo que mantener en cada dedicada.
- (+) Cada taller tiene su `id` de PWA: un taller no puede actualizar el icono instalado de otro, aunque compartan dispositivo.
- (+) Sin VAPID o sin internet, la app funciona igual (principio 7).
- (−) **La clave es un identificador público, no un secreto**: está en `start_url` y en el DOM, y Chrome la manda a Google con el manifiesto y los iconos al generar el WebAPK. Da acceso al nombre y al logo del taller. Es aceptado: no es un dato personal. Contra la enumeración y el abuso: 144 bits, un limitador y un 404 uniforme (SEC-37).
- (−) **`WEB_PUSH_SUBJECT` llega a los servicios push** (en el JWT de VAPID): tiene que ser un buzón de soporte, no un correo personal.
- (−) **El upsert de suscripciones es una excepción acotada al invariante 2** (`tenantId` en toda consulta): busca por `endpoint` global y solo reasigna si `p256dh` y `auth` coinciden (D-270, anotada en `security.md`).
- (−) En LAN, la raíz de la CA interna de Caddy no tiene restricción de nombres: quien obtenga `caddy_data` puede suplantar cualquier web en los dispositivos que la confían (SEC-43). Se instala solo en dispositivos del taller y se prefiere `auto` con dominio real.
- (−) El iPhone no comparte almacenamiento con Safari ni actualiza el icono instalado: hay que iniciar sesión otra vez dentro de la PWA y reinstalar si cambia el logo.
- (−) En LAN, cada dispositivo tiene que confiar en la CA interna, y push necesita salida a internet. Chrome Android puede crear un acceso directo en vez de WebAPK.
- (−) Dependencias nuevas: `sharp` (nativa, prebuilt glibc), `web-push` y `vite-plugin-pwa`. El SW con alcance `/` necesita un interruptor de emergencia documentado (SEC-41).
- (−) Los avisos encolados se pierden si el proceso cae (sin outbox). El panel sigue siendo la fuente de verdad.

## Alternativas descartadas
- **Subdominio por taller** (`<taller>.dominio`, manifiesto estático por host): exige DNS y un certificado comodín. No sirve en dedicadas en LAN ni por IP, y mete el dominio en la lógica de despliegue (D-237).
- **Manifiesto `blob:` o `data:` URL generado en el cliente**: Chrome resuelve `start_url`, `scope` e iconos contra la URL del manifiesto. Con `blob:` o `data:` no hay un origen válido, la instalación falla o es inestable, y el navegador no puede volver a pedirlo para actualizar el icono.
- **Manifiesto autenticado por cookie con `<link rel=manifest crossorigin="use-credentials">`**: el JWT vive en `localStorage`, no en una cookie. Añadir una cookie de sesión abre CSRF y dos mecanismos de sesión. Además, con la sesión cerrada la PWA instalada se quedaría sin manifiesto ni iconos.
- **Logo en un volumen del contenedor**: un volumen más por instalación, fuera de `backup-db.sh` y que se pierde con un `down -v`. Además, hay que servir ficheros del disco con sus propios riesgos de ruta.
- **Logo en S3 u otro almacenamiento de objetos**: es una integración externa obligatoria para una función básica. No sirve en dedicadas sin internet y añade credenciales por instalación.
- **Clave en `Tenant` o en `TenantSettings`** en lugar de una tabla aparte: `TenantSettings` puede no existir, se lee sin `select` en muchos sitios y `GET /settings` la devuelve entera. `Tenant` mezclaría la identidad con la marca (D-246).
- **Outbox persistente para los avisos**: más tablas y otro proceso de reintento para avisos que no son críticos (D-260).
