# F-PWA · App instalable por taller (logo, instalación, service worker y push) · evaluación y diseño

**Veredicto:** hacer ahora (F5, épica E-04). Se hace en las 5 tareas T-0035 a T-0039 (D-241). El diseño cabe en el código actual sin romper nada: tablas nuevas, endpoints nuevos y cabeceras.
**Tamaño:** L en total (T-0035 M · T-0036 M · T-0037 M · T-0038 S/M · T-0039 S/M) · **Valor:** alto (móvil del mecánico y de recepción, avisos que piden acción) · **Riesgo:** medio (endpoint público, subida de ficheros, peticiones salientes a los servicios push, service worker con alcance `/`).
**ADR:** [0008 · PWA por taller](../../../decisions/0008-pwa-por-taller.md).

Decisiones de partida: D-237 a D-241 (README de la épica). Decisiones de negocio tomadas en T-0034: **D-242** (destinatarios de la alerta de tiempo), **D-243** (para todos, solo depende de VAPID), **D-244** (texto genérico, sin matrícula ni datos personales) y **D-245** (dónde sale el logo). Las decisiones técnicas de este spec van de **D-246 a D-270** (tabla al final). Incorpora la revisión de `security` en T-0034 (APTO CON CAMBIOS); los riesgos están en `docs/architecture/security.md` como SEC-36 a SEC-43. **Estado del spec: cerrado.**

---

## 1. Problema y usuarios

- **Mecánico (MECHANIC)**: trabaja con el móvil en la mano. Hoy entra al navegador, teclea la dirección e inicia sesión. No se entera de que le han asignado trabajo si no mira la pantalla.
- **ADMIN / SUPERADMIN**: aprueban los borradores del asistente. Hoy solo ven el contador del menú si tienen la app abierta.
- **Recepción (RECEPTIONIST)** y ADMIN: mueven las OT. La alerta de tiempo en estado (T-0033) solo se ve en el panel.
- **Taller**: quiere que la app del móvil lleve **su** nombre y **su** logo, y que el logo salga en la app (D-238).

## 2. Encaje

- Scope: dentro. Es la app de gestión del taller, sin funcionalidades nuevas de negocio salvo los avisos.
- Features: **F-PWA (nueva)**; amplía **F-CFG** (Ajustes > Empresa: logo y nombre corto), **F-TV** (logo en la cabecera), **F-VOICE** (avisos del asistente), **F-PLAN / F-SRV** (avisos de asignación), **F-WF** (alerta de tiempo por push) y **F-AUTH** (cerrar sesión da de baja el aviso del dispositivo). Nota: el README de la épica dice `F-SETTINGS`; en `features.md` se llama **F-CFG**.
- Decisiones previas respetadas: D-170 (TV por HTTP), D-173 (CSP completa en Report-Only), D-175 (`TRUST_PROXY`), D-179 (patrón de limitador), D-216 (sustituida en parte por D-239), ADR 0002 (un solo código, sin dominios, integraciones opcionales), ADR 0003 (SUPERADMIN limitado a su tenant).
- Conflictos: ninguno. **Hallazgo:** ya existe `TenantSettings.companyLogoUrl` (URL libre en Ajustes > Empresa, la usa la TV en `display-screens.service.ts:131`). Este diseño la deja obsoleta (D-254).

## 3. Preguntas abiertas del README, resueltas

| Pregunta | Elegida | Descartada (por qué) |
|---|---|---|
| Manifiesto: `id` | `"/app/<TenantBranding.id>"` (UUID propio de la tabla nueva, estable aunque rote la clave) (D-249) | `id` con la clave: rotarla «desinstalaría» la app; sin `id`: Chrome lo deduce de `start_url`, que lleva la clave |
| Manifiesto: `start_url` | `"/?source=pwa&k=<appKey>"` (D-249) | `"/"` a secas: en iPhone, la PWA arranca con un almacenamiento vacío y no sabría de qué taller es para mostrar el logo en el login |
| Manifiesto: `scope` | `"/"` (D-249) | `"/app/"`: las rutas de la SPA cuelgan de `/` y saldrían del modo app |
| Sesión cerrada en la PWA instalada (riesgo de Chrome Android) | La marca del taller (clave, nombre, versión del logo) se guarda en el dispositivo al iniciar sesión y **no se borra al cerrar sesión**. En modo app se sigue enlazando el manifiesto del taller, y el login muestra su logo y su nombre (D-251) | Quitar el `<link rel=manifest>` al cerrar sesión. No hay riesgo de que «se actualice» al genérico: no existe un manifiesto genérico. Pero el login de la PWA perdería el logo, que exige D-245 |
| Login genérico | Sin `<link rel=manifest>` en `index.html`. En una pestaña normal, el manifiesto solo se enlaza con la sesión iniciada (D-237, D-251) | Un manifiesto genérico estático: Chrome ofrecería instalar la app sin marca antes del login |
| Clave: longitud | 18 bytes de `crypto.randomBytes` → **24 caracteres base64url** (144 bits) (D-247) | 32 bytes: URL más larga sin ganancia real; un UUID v4: 122 bits y formato reconocible |
| Clave: rotación | Sin rotación automática. Se rota a mano con un script de soporte, `pnpm tenant:app-key --rotate <tenantId>` (D-247) | Rotación periódica o un botón en Ajustes: solo protege el nombre y el logo, y deja sin icono a las PWA instaladas hasta que se abren |
| Clave: dónde | Tabla nueva **`TenantBranding`**, 1:1 con el tenant, junto al logo y los iconos (D-246) | `Tenant`: mezclaría la identidad con la marca. `TenantSettings`: la fila puede no existir, se carga sin `select` en muchos sitios (arrastraría los bytes del logo) y `GET /settings` la devuelve entera |
| Clave: cómo llega al front | En **`GET /settings/appearance`** (cualquier rol, ya se llama tras el login), con un bloque `branding` (D-248) | En la respuesta del login: el login es público y genérico, mejor que no crezca. `GET /me`: existe (duplicado en `apps/backend/src/me.controller.ts` y `apps/backend/src/me/me.controller.ts`), pero solo devuelve el JWT decodificado; `appearance` ya trae la marca visual y se pide tras el login |
| Logo: almacenamiento | En la BD (`TenantBranding`, `bytea`), ya re-codificado con `sharp`. Entra en los backups y no necesita volumen (D-246, D-252) | Volumen o S3: piezas nuevas en cada dedicada y fuera de `backup-db.sh` (ADR 0008) |
| Logo: formatos | PNG, JPEG y WebP (WebP se mantiene: D-268). **Sin SVG** (D-252) | SVG: puede llevar script, y `sharp` lo rasteriza con librsvg, otra superficie de ataque más |
| Logo: tamaño | ≤ 2 MB. Entre 128 y 4096 px por lado (D-252) | Sin mínimo: los iconos de 512 saldrían borrosos |
| Logo: iconos derivados | 192, 512, maskable 512, Apple 180, favicon 32 y logo de la app ≤ 512 (D-253) | Generarlos en el navegador: la validación estaría en el cliente |
| Logo: fondo del maskable | Blanco `#FFFFFF`, con el logo dentro de la zona segura (D-253) | `brandColor`: no se garantiza el contraste con el logo |
| Logo: `sharp` en Docker | Prebuilt `@img/sharp-linux-*` (glibc) en las imágenes `node:20-bookworm(-slim)`. Funciona con `--ignore-scripts` (D-252) | `jimp` (JS puro): más lento y sin WebP fiable |
| Logo: otras pantallas | Según D-245: barra de la app, PWA, login de la PWA instalada, cabecera de la TV y, más adelante, documentos | — |
| SW: herramienta | `vite-plugin-pwa` en modo `injectManifest` (Workbox) con `src/sw.ts` propio (D-255) | Escrito a mano: habría que reimplementar el versionado y la limpieza del precache. `generateSW`: los manejadores de push quedarían en `importScripts` sueltos |
| SW: qué se cachea | Solo los estáticos con hash (`/assets/*`) y `offline.html`. `/api` nunca y la navegación siempre por la red (D-255) | Cachear `index.html` o la API: verías versiones y datos viejos tras un despliegue |
| SW: sin conexión | La navegación falla → `offline.html` («Sin conexión», «Reintentar») (D-255) | Modo sin conexión con datos: fuera de alcance |
| SW: versión nueva | `registerType: 'prompt'`. Aviso «Hay una versión nueva» con el botón «Actualizar» (`SKIP_WAITING` y recarga) (D-255) | `autoUpdate`: recargaría en mitad de un formulario |
| SW: `/tv/*` | Ni se registra desde `/tv/*` ni intercepta `/tv/*`, `/api/*` ni `/api/display/*`. Por HTTP no existe (no es contexto seguro) (D-255) | Precachear la TV: rompería el respaldo por HTTP (D-170) |
| Push: tablas | `PushSubscription` y `UserPushPreference`, más la tabla de cruces `WorkOrderStatusAlertPush` (D-258, D-262) | Las preferencias en JSON en `User`: sin validación ni índices |
| Push: lista blanca | Hosts de FCM, Mozilla, Apple y WNS. Solo `https`, puerto 443, sin IP. Se comprueba al suscribir y al enviar (D-259) | Comprobar solo «no es una IP privada»: cualquier host público serviría de relé |
| Push: contenido | Genérico según D-244. En `data` va solo `kind`, `url` (ruta interna con UUID opaco) y `tag` | — (lo decidió el usuario) |
| Push: limpieza | 404, 410 y 403 → se borra. «Cerrar sesión» explícito → `DELETE`. «Quitar» desde la lista de dispositivos. Usuario borrado → cascada. Fallos repetidos → cron diario. **No** al caducar el JWT (D-263, D-269) | Esperar a que caduque: se mandarían avisos al dispositivo de un usuario que ya no está |
| Push: envío | Tras el commit, sin bloquear: buffer por petición y cola en memoria (D-260) | Outbox persistente: más complejidad para un aviso que no es crítico. Enviar dentro de la transacción: avisaría de cambios que luego se deshacen |
| Alerta de tiempo: cómo | Cron cada 5 min. «Una vez por cruce» con una fila única `(workOrderId, statusChangedAt)` (D-262) | Una columna en `WorkOrder`: toca `updatedAt` (`@updatedAt`) en cada aviso |
| Alerta de tiempo: a quién | ADMIN, SUPERADMIN y RECEPTIONIST (D-242) | El mecánico de la OT (D-242) |
| Plan | Para todos. Solo depende de que haya VAPID (D-243) | Feature de plan en F-PLATFORM (D-243) |
| Dedicadas en LAN | Requisitos documentados: CA de confianza en cada dispositivo, nombre o IP fija y salida a 443 hacia los hosts push. Sin internet, no se configura VAPID (D-266) | Push por LAN sin servicios externos: no existe en los navegadores |
| iPhone | iOS 16.4+, push solo con la app instalada, hay que iniciar sesión dentro de la PWA y el icono no se actualiza (§9) | — (limitaciones de la plataforma) |

---

## 4. Propuesta funcional

### 4.1 Flujo de instalación (solo con la sesión iniciada, D-237)

1. El usuario inicia sesión en el navegador (login genérico, sin manifiesto ni logo del taller).
2. Tras el login, `GET /settings/appearance` devuelve `branding`. La app guarda la marca en `localStorage` y enlaza `<link rel="manifest">`, `<link rel="apple-touch-icon">`, `<meta name="apple-mobile-web-app-title">`, `<meta name="theme-color">` y el favicon del taller (§5.2).
3. **«Instalar app»** sale en el **menú de usuario** de la barra superior (`shared/ui/app-shell/topbar.tsx`, encima de «Cerrar sesión») y en la página **`/cuenta/app` «App y avisos»** (todos los roles). La página tiene su propia entrada en el mismo menú. No hay banner (D-264).
4. Según la plataforma:
   - **Chrome y Edge (Android y escritorio)**: la app escucha `beforeinstallprompt`, hace `preventDefault()` y guarda el evento. «Instalar app» solo sale si hay evento guardado. Al pulsarlo, `prompt()`, y con `userChoice` = `accepted` se oculta. `appinstalled` también lo oculta.
   - **iPhone/iPad (Safari, y Chrome iOS desde 16.4)**: no hay `beforeinstallprompt`. Si `navigator.standalone !== true`, «Instalar app» abre un diálogo con tres pasos: 1) Toca **Compartir** (cuadrado con flecha hacia arriba). 2) **«Añadir a pantalla de inicio»**. 3) **«Añadir»**. Debajo, la nota: «Para recibir avisos necesitas iOS 16.4 o posterior y abrir la app desde el icono».
   - **Otros navegadores** (Firefox de escritorio, Safari de macOS): sin evento y sin ser iOS, «Instalar app» no sale.
5. **Se oculta** si `matchMedia('(display-mode: standalone)').matches`, `matchMedia('(display-mode: fullscreen)').matches` o `navigator.standalone === true` (ya estamos en la app), tras `appinstalled`, o si `window.isSecureContext === false` (HTTP).
6. La app instalada arranca en `start_url` (`/?source=pwa&k=<clave>`). Con sesión, va a `/dashboard`. Sin sesión, va a `/login` con el logo y el nombre del taller (§4.2).

### 4.2 Login de la PWA instalada con la sesión cerrada (D-245, D-251)

- Al arrancar, si la URL lleva `k` y no hay marca guardada (primer arranque en iPhone, que tiene el almacenamiento separado de Safari), la app pide `GET /api/public/pwa/<k>/manifest.webmanifest`. Si la clave no existe (404), se queda en el login genérico. Reglas:
  - `k` se acepta **solo en modo app** y si cumple `^[A-Za-z0-9_-]{24}$`.
  - El manifiesto se pide con `httpRequest(..., { auth: false })` (o un equivalente sin JWT).
  - De la respuesta solo se guardan `name` (≤ 45) y `short_name` (≤ 12). Las URLs del icono y del logo se montan con la clave ya validada, **nunca** desde `icons[].src`.
  - `k` se quita **siempre** de la URL con `history.replaceState`, también fuera del modo app y aunque falle la petición.
- En `/login`, **solo en modo app** (`display-mode: standalone` o `navigator.standalone`) y con marca guardada, se ven el logo (`/api/public/pwa/<clave>/logo.png?v=<versión>`) y el nombre del taller encima del formulario. En una pestaña normal, el login sigue genérico y sin logo.
- Al cerrar sesión, la marca **no se borra**: no es un dato sensible (nombre y logo, que ya son públicos por la clave). Si inicia sesión un usuario de **otro** taller, se sobrescribe. Su manifiesto tiene otro `id`, así que Chrome no actualiza la PWA instalada del primer taller con el nombre y los iconos del segundo.

### 4.3 Logo (D-245, D-252 a D-254)

- **Quién**: ADMIN y SUPERADMIN (`@Roles(Role.ADMIN)`, SA implica ADMIN) suben, cambian y quitan el logo en **Ajustes > Empresa** (`settings-empresa-page.tsx`), con vista previa y el botón «Quitar logo» (con confirmación). En la misma tarjeta está el **«Nombre corto de la app»** (opcional, ≤ 12 caracteres; ayuda: «Es el nombre que sale bajo el icono del móvil»).
- El campo **«URL del logotipo»** (`companyLogoUrl`) sale de la UI (D-254).
- **Dónde sale** (D-245):
  1. **Barra de la app**: el `Brand` de `shared/ui/app-shell/sidebar.tsx:35` (plegada, desplegada y cajón del móvil, `:341`) muestra el logo con `object-contain` en lugar del cuadro con el color de marca. Si la barra superior del móvil muestra marca, también. Sin logo, todo queda como hoy.
  2. **PWA**: los iconos del manifiesto (pantalla de inicio, lanzador, ventana en escritorio) y la pantalla de bienvenida (Android la monta con el icono de 512 y `background_color`). En iPhone, `apple-touch-icon`. Además, el **favicon de la pestaña** tras el login (D-253).
  3. **Login de la PWA instalada** con la sesión cerrada (§4.2).
  4. **Cabecera de la TV** (`features/tv/pages/tv-page.tsx:120`), que ya pinta `shop.logoUrl`.
  5. **Documentos** (OR, presupuesto y factura): previsto. Hoy son marcadores en `features/documents`. Cuando existan, el servidor leerá `TenantBranding.logoPng`. Fuera de E-04.
- **Sin logo**: icono por defecto de la app (genérico, estático en el front: `apps/frontend/public/icons/default-{192,512,maskable-512,apple-180,32}.png`). El manifiesto apunta a esos ficheros, y la barra y la TV quedan como hoy.

### 4.4 Avisos push (D-239, D-242 a D-244)

**Activación (T-0038)**, en `/cuenta/app`:
- `GET /push/config` → `{ enabled: false }`: la sección de avisos **no se ve** (D-243). Solo queda «Instalar app».
- Navegador sin `PushManager` o sin SW: «Este navegador no permite avisos».
- iPhone sin instalar (`navigator.standalone !== true`): «Instala la app y ábrela desde el icono para activar los avisos», con los pasos de §4.1.
- Permiso `denied`: «Has bloqueado los avisos. Actívalos en los ajustes del navegador o del móvil».
- Botón **«Activar avisos»**, siempre con un gesto del usuario: `Notification.requestPermission()`, después `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` y `POST /push/subscriptions`.
- Interruptores por aviso (solo los que aplican al rol, §6.3) y el botón **«Enviar aviso de prueba»**.
- **«Mis dispositivos»**: la lista de `GET /push/subscriptions` muestra `deviceLabel` y la fecha de alta, con «Este dispositivo» marcado; nunca el endpoint. Cada uno tiene «Quitar», y hay un «Quitar todos» con confirmación (D-269).
- En cada arranque con sesión: si hay suscripción, se reenvía con `POST` (upsert). Si su `applicationServerKey` no coincide con la de `/push/config` (VAPID rotada), se da de baja y se vuelve a suscribir (D-265).

**Los avisos de v1.** Textos fijos según D-244: sin matrícula, cliente ni ningún dato personal.

| `kind` | Cuándo | Destinatarios | Título · texto | `url` al tocar |
|---|---|---|---|---|
| `ASSISTANT_APPROVAL_PENDING` | Un borrador pasa a `PENDING_APPROVAL` en `confirm()` (`assistant-drafts.service.ts:754-765`) | ADMIN y SUPERADMIN del tenant, menos el autor | «Asistente» · «Hay un borrador del asistente por aprobar» (N > 1 en la misma petición: «Hay N borradores…») | `/asistente/por-aprobar` |
| `ASSISTANT_RESULT` | `approve()` deja el borrador en `APPLIED` (`:806-816`). `reject()` lo deja en `REJECTED` (`:820` y sigs.) | El autor del borrador, si no es quien aprueba | «Asistente» · «Tu borrador del asistente se ha aprobado» / «…se ha rechazado» | `/asistente` |
| `MECHANIC_ASSIGNMENT` | El mecánico de una visita (`WorkSlot.mechanicId`) o de una mano de obra (`WorkOrderServiceLabor.mechanicId`) pasa a ser un usuario distinto del que hace la acción, al crear o al cambiar (D-261) | Ese usuario | «Trabajo asignado» · «Tienes un trabajo nuevo asignado» (visita de cita sin OT: «Tienes una cita nueva asignada»; varios: «Tienes N trabajos nuevos asignados») | OT: `/work-orders/<uuid>` · cita sin OT: `/schedule?date=AAAA-MM-DD` (T-0038 confirma que la agenda lee ese parámetro; si no, `/schedule`) · varios: `/workflow?view=today` |
| `STATUS_TIME_ALERT` | El cron detecta que una OT ha cruzado `alertAfterMinutes` de su columna (§6.6) | ADMIN, SUPERADMIN y RECEPTIONIST (D-242) | «Alerta de tiempo» · «Una OT ha superado su tiempo en estado» (varias: «N OT han superado…») | Una: `/work-orders/<uuid>` · varias: `/dashboard` |
| `TEST` | `POST /push/test` | El propio usuario (sus dispositivos) | «Gestión Taller» · «Aviso de prueba: los avisos funcionan» | `/cuenta/app` |

Reglas comunes:
- Nunca se avisa al usuario que hace la acción.
- Se agrupa **un aviso por destinatario y `kind`** en cada petición o pasada del cron.
- Con la preferencia desactivada, no se envía.
- Sin VAPID no se envía nada ni se encola.
- Al tocar el aviso, la app se abre o se enfoca en `url`. Sin sesión, va al login y después vuelve a `url` (§7.4).

---

## 5. Impacto técnico: manifiesto, clave y logo

### 5.1 Modelo (migración aditiva, T-0035 crea la tabla y T-0036 la usa)

```prisma
model TenantBranding {
  id                  String    @id @default(uuid())   // base del `id` del manifiesto: "/app/<id>"
  tenantId            String    @unique
  appKey              String    @unique @db.VarChar(32) // 24 chars base64url (D-247)
  appShortName        String?   @db.VarChar(12)
  logoVersion         Int       @default(0)            // 0 = sin logo; +1 en cada subida o borrado
  logoPng             Bytes?    // logo para la app y documentos, lado mayor ≤ 512, PNG con transparencia
  icon192Png          Bytes?
  icon512Png          Bytes?
  maskable512Png      Bytes?
  appleTouch180Png    Bytes?
  favicon32Png        Bytes?
  logoUpdatedAt       DateTime?
  logoUpdatedByUserId String?   // sin FK: solo traza
  createdAt           DateTime  @default(now())
  updatedAt           DateTime  @updatedAt
  tenant              Tenant    @relation(fields: [tenantId], references: [id])
}
```

- **Siempre con `select` explícito.** Los `Bytes` solo se leen en el endpoint del fichero que se pide.
- La fila se crea **de forma perezosa**: con `upsert` por `tenantId` en `GET /settings/appearance` y al subir el logo. `appKey = randomBytes(18).toString('base64url')`. Si choca con la restricción única (P2002), se reintenta hasta 3 veces.
- `TenantSettings.companyLogoUrl` se **conserva** (las migraciones son aditivas) pero deja de editarse:
  - Sale de `UpdateTenantSettingsDto`. Con `whitelist: true`, el campo que llegue se descarta.
  - Al subir un logo se pone a `null`.
  - La TV la usa como respaldo solo si **no hay logo subido** y la URL es `https:`. Si no, `logoUrl: null`.
  - Esto cierra la mitad de SEC-10 (D-254).

### 5.2 Endpoints (el backend no lleva el prefijo `/api`: lo quita Caddy con `handle_path`, y nginx con `rewrite`)

| Método y ruta | Roles | Qué hace |
|---|---|---|
| `GET /settings/appearance` (ampliado) | cualquier rol del tenant (como hoy) | Añade `branding: { appKey, appName, appShortName, logoVersion }`. `appName` = `TenantSettings.companyName` (sin espacios sobrantes) o, si falta, `Tenant.name`, recortado a 45 caracteres |
| `PUT /settings/logo` (multipart, campo `logo`) | `@Roles(Role.ADMIN)` | Valida, re-codifica y guarda el logo y los iconos. `logoVersion++`. Devuelve `{ logoVersion }` |
| `DELETE /settings/logo` | `@Roles(Role.ADMIN)` | Pone a `null` los `Bytes` y hace `logoVersion++` |
| `PATCH /settings/branding` `{ appShortName: string \| null }` | `@Roles(Role.ADMIN)` | DTO: `@IsOptional() @IsString() @MaxLength(12)`, sin espacios sobrantes; vacío → `null` |
| `GET /public/pwa/:key/manifest.webmanifest` | público | Manifiesto (§5.3) |
| `GET /public/pwa/:key/icons/:file` | público | `:file` ∈ {`icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png`, `favicon-32.png`}. Cualquier otro valor → 404 |
| `GET /public/pwa/:key/logo.png` | público | Logo ≤ 512 (barra de la app y login de la PWA) |
| `GET /display/:token/logo.png` | público por el token de la TV | Logo para la cabecera de la TV. Pasa la lista de rutas HTTP de Caddy (`/api/display/*`, D-170) sin exponer la clave del taller a la TV. `shop.logoUrl` = `/api/display/<token>/logo.png?v=<n>`. Hace **la misma comprobación de token y revocación** que `getTodayForToken` y usa el mismo limitador. `Cache-Control: private, max-age=86400`, nunca `public` ni `immutable` |

Los controladores de `/settings/*` llevan `@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` y el `tenantId` sale de `@TenantId()`. Los públicos van en un `PublicPwaController` sin guardas, cada uno con su comentario `PÚBLICO` (los marca `_generated/api-endpoints.md`).

**Defensas del endpoint público** (D-247, SEC-37):
- `:key` tiene que cumplir `^[A-Za-z0-9_-]{24}$`. Si no, 404 sin consultar la BD.
- **Un 404 idéntico** (mismo cuerpo `{"message":"Not found"}` y mismas cabeceras, con `Cache-Control: no-store`) para estos cuatro casos: clave mal formada, clave inexistente, `logo.png` sin logo subido y `:file` desconocido.
- **Limitador** en memoria por IP, **120 peticiones/min** (la IP real llega con `TRUST_PROXY`, D-175):
  - Responde 429 con `Retry-After` y `Cache-Control: no-store`.
  - El mapa está acotado y expulsa las entradas caducadas. No se vacía entero como en `display-screens.service.ts:179`.
  - Las IPv6 se agrupan por /64.
  - En el modo `external`, `X-Forwarded-For` se puede falsear. Queda como deuda de SEC-06.
- No devuelve `tenantId`, correo, CIF, dirección ni teléfono: solo lo que se lista en §5.3. **El manifiesto nunca lleva `tenantId`.**
- Cabeceras:
  - `X-Content-Type-Options: nosniff`. La pone Caddy y **también Nest** en estos endpoints, por si se llega sin el proxy.
  - `Cross-Origin-Resource-Policy: same-origin` y `X-Robots-Tag: noindex`.
- **LRU pequeña en memoria** de los `bytea` servidos, con clave `(tenantId, fichero, logoVersion)` y unas 64 entradas. Así no se lee la BD en cada icono.

### 5.3 Manifiesto

```json
{
  "id": "/app/<TenantBranding.id>",
  "name": "<appName, ≤45>",
  "short_name": "<appShortName o derivado, ≤12>",
  "start_url": "/?source=pwa&k=<appKey>",
  "scope": "/",
  "display": "standalone",
  "lang": "es",
  "dir": "ltr",
  "theme_color": "<TenantSettings.brandColor validado #RRGGBB, o #2575FF>",
  "background_color": "#FFFFFF",
  "icons": [
    { "src": "/api/public/pwa/<k>/icons/icon-192.png?v=<n>", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/api/public/pwa/<k>/icons/icon-512.png?v=<n>", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/api/public/pwa/<k>/icons/maskable-512.png?v=<n>", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

- **Sin logo**, los `src` apuntan a `/icons/default-*.png` (estáticos del front, mismo origen).
- **`short_name` derivado**: si `appName` tiene 12 caracteres o menos, `appName`. Si no, la primera palabra recortada a 12. (D-250)
- Sin `orientation`: el móvil gira libremente. Sin `shortcuts`, `screenshots` ni `related_applications`.
- Las rutas de `start_url`, `scope`, `id` e iconos son **relativas al origen**: no hay dominios en el código (regla 10). El navegador resuelve `start_url` contra la URL del manifiesto (mismo origen, `/api/...`). **En desarrollo** el front llama a `http://localhost:3000`, otro origen. Para probar la PWA en local hay que usar `VITE_API_BASE_URL=/api` con `server.proxy` de Vite (`/api` → `http://localhost:3000`, quitando el prefijo). T-0036 lo añade a `vite.config.ts`.
- **Caché**:
  - Manifiesto: `Content-Type: application/manifest+json; charset=utf-8`, `Cache-Control: public, max-age=300` y `ETag` = `"<logoVersion>-<hash del JSON>"`.
  - Iconos y logo: `Content-Type: image/png`. `Cache-Control: public, max-age=31536000, immutable` **solo si `v` coincide con la `logoVersion` actual**. Si `v` falta o es otra, se sirve la actual con `public, max-age=300`.
  - `ETag` y 304 en todos.

### 5.4 Subida y re-codificación del logo (T-0035, D-252, D-253)

- `FileInterceptor('logo', { storage: memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0, parts: 1 } })`, igual que `AUDIO_UPLOAD_OPTIONS`. Se procesa en memoria y nunca se escribe en disco.
- **Limitador**: 10 subidas por hora y usuario (429). **Semáforo**: 1 procesado de imagen a la vez por proceso; el resto espera en cola. `sharp.cache(false)` al arrancar el módulo.
- `lib/logo.ts`, con el patrón de `assistant/lib/audio.ts`. **Todo esto va antes de decodificar:**
  - Tipo declarado (sin parámetros) ∈ {`image/png`, `image/jpeg`, `image/webp`}.
  - **Firma**: PNG `89 50 4E 47 0D 0A 1A 0A`; JPEG `FF D8 FF`; WebP `RIFF` en 0 y `WEBP` en 8. Debe casar con el tipo declarado.
  - `metadata().format` ∈ {`png`, `jpeg`, `webp`}, que solo lee la cabecera, y coincide con la firma.
  - Vacío o tipo que no casa → 415 «El logo debe ser una imagen PNG, JPEG o WebP». Más de 2 MB → 413 «El logo no puede pasar de 2 MB».
  - Ancho y alto de `metadata()` entre 128 y 4096 px. Si no → 422 «El logo debe medir entre 128 y 4096 píxeles por lado».
- **Una sola decodificación**: `sharp(buffer, { limitInputPixels: 4096 * 4096, pages: 1, sequentialRead: true })`, con `failOn` en su valor por defecto (`'warning'`), `.timeout({ seconds: 10 })`, `.rotate()` y `resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })`, y luego `.png().toBuffer()`. Ese intermedio de ≤ 1024 px es el único que se decodifica del original. Todos los derivados, incluido el logo de la app ≤ 512, salen de él.
  - Un PNG o WebP animado conserva solo el primer fotograma.
  - Sin `withMetadata()`: la salida PNG no lleva EXIF, XMP, ICC ni chunks `tEXt`.
- **Cualquier error de `sharp`** → 422 «No se ha podido leer la imagen». Se registra un `warn` **sin el buffer ni el mensaje de libvips** (solo el tenant, el usuario y el tamaño).
- Derivados, todos PNG (`compressionLevel: 9`), a partir del intermedio:

| Campo | Tamaño | Cómo |
|---|---|---|
| `logoPng` | lado mayor ≤ 512 | Del intermedio, `resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })`, con transparencia |
| `icon192Png` / `icon512Png` | 192² / 512² | `fit: 'contain'`, fondo transparente, margen del 8 % |
| `maskable512Png` | 512² | Lienzo blanco `#FFFFFF` y logo `contain` en un cuadro centrado de **288×288**. Es el cuadrado inscrito en el círculo seguro del 80 %: 409,6 / √2 ≈ 290 |
| `appleTouch180Png` | 180² | Lienzo blanco `#FFFFFF` y logo `contain` en 148×148 centrado. Se aplana (iOS pinta de negro la transparencia) |
| `favicon32Png` | 32² | `contain`, transparente |

- Todo se guarda en **una sola** escritura (`update` de `TenantBranding`), junto con `logoVersion = logoVersion + 1`, `logoUpdatedAt` y `logoUpdatedByUserId`.
- **`sharp` en Docker**:
  - La dependencia va en `apps/backend/package.json` con la **versión fijada** (≥ 0.33, sin `^`). `/release-check` la revisa con `pnpm audit` (no hay Dependabot en el repo). Los binarios prebuilt (`@img/sharp-linux-x64` / `-arm64`, glibc) no necesitan scripts de instalación, así que funcionan con el `--ignore-scripts` de `docker/images/backend.Dockerfile:22`. `apps/backend/Dockerfile` usa `node:20-bookworm`, que también sirve.
  - Si `pnpm` 10 pide aprobar builds, `sharp` **no** se añade a `onlyBuiltDependencies`.
  - Verificación en T-0035: `docker build` de las dos imágenes y una subida real dentro del contenedor.

### 5.5 Front: marca y enlaces (T-0035 la barra, T-0036 el resto)

- `index.html`:
  - `lang="es"` y `<title>Gestión Taller</title>`.
  - Favicon genérico `/icons/default-32.png`. Se quita `vite.svg`: hay que actualizar también la lista HTTP de la TV en `common.caddy:53` y el test `docker/images/nginx-routes.test.sh` si lo nombra.
  - **Sin** `<link rel="manifest">`.
- `shared/lib/app-branding.ts`:
  - `localStorage['gestion_taller_app_branding']` = `{ appKey, appName, appShortName, logoVersion }`.
  - **Se valida al leer**: `appKey` con `^[A-Za-z0-9_-]{24}$`, `appName` ≤ 45, `appShortName` ≤ 12 y `logoVersion` entero ≥ 0. Si algo falla, se descarta entera.
  - Las URLs de los iconos y del logo se montan siempre como `/api/public/pwa/<appKey validada>/…`.
  - `applyBrandingLinks(b)` crea o actualiza, en el `<head>`: `link[rel=manifest]`, `link[rel=apple-touch-icon]`, `meta[name=apple-mobile-web-app-title]`, `meta[name=apple-mobile-web-app-capable]=yes`, `meta[name=mobile-web-app-capable]=yes`, `meta[name=apple-mobile-web-app-status-bar-style]=default`, `meta[name=theme-color]` y `link[rel=icon]` (favicon del taller).
  - `removeBrandingLinks()` los quita.
- **Cuándo se enlazan** (D-251): con sesión, siempre. Sin sesión, solo en modo app y con marca guardada. Al cerrar sesión en una pestaña normal se quitan, pero la marca sigue guardada.
- Clave de consulta nueva en `shared/api/query-keys.ts` para `appearance`, si aún no existe.

---

## 6. Impacto técnico: push (T-0037 back, T-0038 front)

### 6.1 Entorno (regla 10, D-243, D-257)

| Variable | Ejemplo | Notas |
|---|---|---|
| `WEB_PUSH_VAPID_PUBLIC_KEY` | `BEl…` (base64url, 65 bytes sin comprimir) | Se genera con `pnpm push:vapid-keys` (script nuevo, envoltorio de `webpush.generateVAPIDKeys()`) |
| `WEB_PUSH_VAPID_PRIVATE_KEY` | `…` (base64url, 32 bytes) | Secreto por instalación. No se registra en los logs |
| `WEB_PUSH_SUBJECT` | `mailto:soporte@ejemplo.com` o `https://…` | Lo pone quien instala. **Sin valor por defecto en el código** |

- **Las tres, o ninguna.** Si falta alguna, o el subject no empieza por `mailto:` o `https://`, o las claves no se decodifican, push queda **desactivado**: un `warn` en el log al arrancar (sin valores), `GET /push/config` → `{ enabled: false, vapidPublicKey: null }`, `POST /push/subscriptions` y `POST /push/test` → 503 «Los avisos no están configurados en este servidor», los disparadores no hacen nada y el cron no corre. La app arranca igual.
- Van **comentadas** en `.env.instance.example`, sin `CAMBIAR_` (son opcionales: `env-check.sh` no debe exigirlas), y documentadas en `deployment-vps.md` §3 (T-0037) y §10 (T-0039).
- Librería: `web-push` (backend). Opciones de cada envío: `TTL` (86400 para asignación y asistente, 3600 para alerta y 60 para la prueba), `urgency: 'normal'` (`'high'` para la asignación), `timeout: 10000` y `topic` **opaco**: `a1` (por aprobar), `a2` (resultado), `m1` (asignación), `s1` (alerta) y `t1` (prueba). Con él, el servicio sustituye el aviso pendiente del mismo tipo sin conocer el nombre del `kind`.
- `web-push` **sin `proxy`**, sin seguir redirecciones y con TLS verificado. Están **prohibidos** `rejectUnauthorized: false` y `NODE_TLS_REJECT_UNAUTHORIZED` (el test de T-0037 lo comprueba con un grep en `src/`).
- `WEB_PUSH_SUBJECT` llega a los servicios push en el JWT de VAPID: debe ser un buzón o URL de soporte, **no un correo personal**.

### 6.2 Modelo (migración aditiva)

```prisma
enum PushKind {
  ASSISTANT_APPROVAL_PENDING
  ASSISTANT_RESULT
  MECHANIC_ASSIGNMENT
  STATUS_TIME_ALERT
}

model PushSubscription {
  id            String    @id @default(uuid())
  tenantId      String
  userId        String
  endpoint      String    @unique            // ≤ 1024, validado contra la lista blanca (§6.4)
  endpointHost  String    @db.VarChar(253)   // para logs y métricas, nunca la URL entera
  p256dh        String    @db.VarChar(128)   // base64url, 65 bytes
  auth          String    @db.VarChar(32)    // base64url, 16 bytes
  deviceLabel   String?   @db.VarChar(60)    // «Android · Chrome», derivado del User-Agent en el servidor
  failureCount  Int       @default(0)
  lastSuccessAt DateTime?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
  tenant        Tenant    @relation(fields: [tenantId], references: [id])
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([tenantId, userId])
}

model UserPushPreference {
  id        String   @id @default(uuid())
  tenantId  String
  userId    String
  kind      PushKind
  enabled   Boolean
  updatedAt DateTime @updatedAt
  tenant    Tenant   @relation(fields: [tenantId], references: [id])
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([userId, kind])
  @@index([tenantId, kind])
}

model WorkOrderStatusAlertPush {
  id              String    @id @default(uuid())
  tenantId        String
  workOrderId     String
  statusChangedAt DateTime  // el cruce es (OT, entrada en el estado)
  notifiedAt      DateTime  @default(now())
  tenant          Tenant    @relation(fields: [tenantId], references: [id])
  workOrder       WorkOrder @relation(fields: [workOrderId], references: [id], onDelete: Cascade)
  @@unique([workOrderId, statusChangedAt])
  @@index([tenantId, notifiedAt])
}
```

- **Sin fila de preferencia = activado.** Solo se guarda el valor explícito.
- **`endpoint` es único en todo el sistema.** Un mismo navegador tiene un solo endpoint.
- **Excepción al invariante 2** (anotada en `security.md`, D-270): el upsert busca **solo por `endpoint`**, sin `tenantId`.
  - Si no existe, se crea con el `tenantId` y el `userId` del JWT.
  - Si es del mismo usuario, se actualizan las claves y `deviceLabel`.
  - Si es de **otro usuario** (de este taller o de otro), solo se reasigna al usuario y tenant actuales cuando `p256dh` y `auth` **coinciden** con los guardados. Si no coinciden → **409**, y el front hace `unsubscribe()` y se vuelve a suscribir (sale un endpoint nuevo).
  - Al reasignar se reinician `failureCount`, `lastSuccessAt` y `deviceLabel`.
  - Así, un dispositivo compartido nunca recibe avisos del usuario anterior, y quien solo conozca un endpoint ajeno no puede secuestrarlo.

### 6.3 Endpoints de push (todos con `@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` y `@Roles(Role.ADMIN, Role.RECEPTIONIST, Role.ADMINISTRATION, Role.MECHANIC)`; SA entra por implicar ADMIN; `tenantId` de `@TenantId()`; DTO con `ValidationPipe({ transform: true, whitelist: true })`)

| Método y ruta | Cuerpo | Respuesta y reglas |
|---|---|---|
| `GET /push/config` | — | `{ enabled, vapidPublicKey }` |
| `POST /push/subscriptions` | `{ endpoint: string (IsUrl https, ≤1024), keys: KeysDto }`. `keys` con `@IsObject() @ValidateNested() @Type(() => KeysDto)`. `p256dh` en base64url que decodifica a **65 bytes y empieza por `0x04`**. `auth` en base64url que decodifica a **16 bytes** | Comprueba que el usuario **existe** en el tenant (`findFirst` por `tenantId` e `id`; si no, 401, por SEC-05) y la lista blanca (si falla, 400 «Servicio de avisos no admitido»). Hace el upsert por `endpoint` de §6.2 (409 si el endpoint es de otro usuario con otras claves). Si el usuario pasa de **10** suscripciones, borra las de `updatedAt` más antiguo. Limitador de **20/min** por usuario (429). Responde `{ ok: true }`. 503 si push está desactivado |
| `DELETE /push/subscriptions` | `{ endpoint }` | `deleteMany` por `tenantId`, `userId` y `endpoint`. Siempre `{ ok: true }` (idempotente). Lo usa «Cerrar sesión» |
| `GET /push/subscriptions` | — | Dispositivos **del propio usuario**: `[{ id, deviceLabel, createdAt, lastSuccessAt, current }]`. **Nunca** el `endpoint` ni las claves. `current` lo calcula el front comparando con su suscripción, que envía como `?endpointHash=<sha256 del endpoint, en hex>` |
| `DELETE /push/subscriptions/:id` | — | `ParseUUIDPipe`. Borra solo si encuentra la fila con `findFirst` por `tenantId`, `userId` e `id`; si no, 404. «Quitar todos» llama a `DELETE /push/subscriptions/all`, que borra por `tenantId` y `userId` (se declara antes de `:id`) |
| `GET /push/preferences` | — | `[{ kind, enabled }]` con los `kind` que aplican al rol |
| `PUT /push/preferences` | `{ items: [{ kind: PushKind, enabled: boolean }] }` (≤ 4) | Comprueba que el usuario existe (si no, 401). Un `kind` que no aplica al rol → 400. Upsert por `(userId, kind)` |
| `POST /push/test` | — | Envía `TEST` a las suscripciones del usuario. Limitador de 5/min por usuario (429). `{ sent: n }` |

**`kind` por rol** (para las preferencias y para no mostrar interruptores sin sentido):
- `ASSISTANT_APPROVAL_PENDING`: ADMIN y SA.
- `ASSISTANT_RESULT`: todos.
- `MECHANIC_ASSIGNMENT`: MECHANIC y cualquier usuario con `isSchedulable = true`.
- `STATUS_TIME_ALERT`: ADMIN, SA y RECEPTIONIST (D-242).

Al enviar, el destinatario se calcula con su rol **actual**: si le bajan de rol, deja de recibir el aviso aunque tenga una preferencia guardada.

### 6.4 Lista blanca del `endpoint` (SSRF, D-259, SEC-38)

`lib/push-endpoint.ts` → `isAllowedPushEndpoint(url): boolean`:
- `new URL(url)` sin errores. `protocol === 'https:'`, `port === ''` **tras normalizar** (443 o sin puerto; `:443` explícito también queda vacío), sin `username` ni `password`, longitud ≤ 1024.
- `hostname` en minúsculas, solo ASCII (`/^[a-z0-9.-]+$/`, sin punycode `xn--`), **sin punto final** (`fcm.googleapis.com.` se rechaza) y **no** una IP literal (v4 ni v6).
- El host es **igual** a una entrada o **termina en `.` + entrada**:
  - `fcm.googleapis.com` (Chrome, Edge Android, Samsung Internet, Opera)
  - `push.services.mozilla.com` (Firefox; cubre `updates.push.services.mozilla.com`)
  - `push.apple.com` (Safari y iOS; cubre `web.push.apple.com`)
  - `notify.windows.com` (Edge en Windows; `*.notify.windows.com`)
- Se comprueba **al suscribir y otra vez antes de cada envío**. `web-push` usa `https.request` sin seguir redirecciones; el test lo fija.
- La lista vive en el código, no en el entorno: son servicios de los navegadores, no dominios de la instalación. Si aparece otro navegador, se añade con un test.

### 6.5 Envío tras el commit, sin bloquear (D-260)

- `PushService.enqueue(event)` **no envía**. Si hay contexto de petición (`AsyncLocalStorage`, abierto por un `PushFlushInterceptor` global), guarda el evento. Si no lo hay (cron), lo pasa directo a la cola.
- El interceptor, cuando el controlador **resuelve sin error** (es decir, con todas sus transacciones ya confirmadas), hace `flush()`:
  - Primero **descarta**, con un `warn`, todo evento con `event.tenantId !== request.user.tenantId`.
  - Agrupa por `(destinatario, kind)`, filtra las preferencias y resuelve las suscripciones (`where: { tenantId, userId: { in } }`).
  - Lo deja en una **cola en memoria** (concurrencia 4, `setImmediate`).
  - Si el controlador lanza, el buffer se descarta.
- La `url` del payload la monta **el servidor** a partir de una plantilla fija por `kind` y un UUID validado (`isUUID`). Nunca se copia de la entrada del cliente.
- La respuesta HTTP **no espera** al envío. Los errores del envío nunca llegan a la petición.
- Si el proceso cae con avisos en cola, se pierden. Es aceptable: el panel y la bandeja siguen siendo la fuente de verdad.
- **Logs**: `kind`, `endpointHost`, estado HTTP y número de avisos. **Nunca** el `endpoint` completo, las claves ni el payload. **Nunca se registra el `WebPushError` entero**: lleva el endpoint y el cuerpo de la respuesta. Solo se registra su `statusCode`.
- **Payload** (JSON, ≤ 1 KB, cifrado `aes128gcm` por `web-push`, RFC 8291):

```json
{ "v": 1, "kind": "MECHANIC_ASSIGNMENT", "title": "Trabajo asignado", "body": "Tienes un trabajo nuevo asignado",
  "url": "/work-orders/1f0c…", "tag": "mechanic-assignment", "icon": "/api/public/pwa/<k>/icons/icon-192.png?v=3" }
```

- `tag` ≤ 64 caracteres. `icon` empieza por `/api/public/pwa/` o por `/icons/`. `url` cumple `safeInternalPath` (§7.1).

- **Respuesta del servicio push** (D-263):
  - 201 → `lastSuccessAt = now` y `failureCount = 0`.
  - 404, 410 o 403 (suscripción caducada, o VAPID que no corresponde) → se **borra** la suscripción.
  - 413 o 400 → `warn` (es un bug nuestro) y `failureCount++`.
  - 429 o 5xx, o *timeout* → `failureCount++`, sin reintento en v1.

**Puntos de enganche** (T-0037 verifica cada uno con un test):

| Aviso | Fichero y punto | Nota |
|---|---|---|
| Por aprobar | `assistant/assistant-drafts.service.ts` `confirm()`, tras `persistOutcome` (`:760`) con `status === PENDING_APPROVAL` | Destinatarios: ADMIN y SA del tenant (`user.findMany` con `TenantPrisma.where`) menos el autor |
| Resultado | `approve()` tras `persistOutcome` (`:810`) solo si `status === APPLIED`; `reject()` tras el `updateMany` (`:840`) con `count === 1` | Si `approve()` deja el borrador en `PENDING_APPROVAL` (alguna acción falló), no hay aviso |
| Asignación: visitas | `work-slots/work-slots.service.ts`: `create` (`:197`) y `createInTx` (`:404`, `mechanicId` en `:418-424`); `update` (`:454`, `mechanicId` en `:495`); `syncOwnerSlots` (`:659`, `:727`), que usan `syncWorkOrderSlots` (`:842`) y las citas; `autoPlace` (`:566`) y `resolvePlacement` (`:1212`, `:1229`) | Se compara el `mechanicId` de antes con el de después. Así se cubren también el asistente (`ASSIGN_APPOINTMENT_MECHANIC` llama a `update`, `assistant-existing-appointment.applier.ts:444`; `CREATE_APPOINTMENT`, `assistant-appointment.applier.ts:123`) y `appointments.service.ts:674` |
| Asignación: organizador | `shop-day/shop-day.service.ts` `autoPlan` con `apply: true` (`:576`, cambios en `:658-701`) | Cuenta como acción del usuario que lo pulsa: avisa al mecánico nuevo, agrupado |
| Asignación: mano de obra | `work-order-services/work-order-services.service.ts`: `createWorkOrderLabor` (`:489`, `:522`), `updateWorkOrderLabor` (`:557`, `:633`) y `applyTemplate` (`:84`, `:138`) si la plantilla trae mecánico | Cubre `ADD_LABOR` del asistente (`assistant-applier.registry.ts:232`) si pasa por estos métodos. T-0037 lo confirma |
| — | `work-orders/workflow/work-order-workflow.service.ts:271` y `work-order-parts.service.ts:49/790` | **No** son puntos de asignación: solo filtran o leen `mechanicId` (el prompt de T-0034 los citaba) |

### 6.6 Cron de la alerta de tiempo en estado (D-262)

- `PushStatusAlertService` con `@Cron('*/5 * * * *', { name: 'push-status-alerts' })`. Solo corre si push está activado. Tiene una salvaguarda contra solapes: si la pasada anterior no ha terminado, se salta esta.
- **Por tenant** (no hay consultas sin tenant salvo la primera, que es mantenimiento como `assistant-cleanup.service.ts`):
  1. `workOrderColumn.findMany({ where: { alertAfterMinutes: { not: null } }, select: { tenantId, mappedStatus, alertAfterMinutes } })`, filtrando con `canHaveStatusAlert`.
  2. Para cada tenant, las OT con `TenantPrisma.where(tenantId, { invoicedAt: null, OR: [{ status, statusChangedAt: { lte: now − L, gt: now − L − 72 h } }] })`. Es el mismo criterio que `dashboard.service.ts:389` y `work-orders/lib/status-alert.ts`, más una ventana de 72 h (cubre un fin de semana cerrado, D-267): tras un despliegue no se avisa de OT vencidas hace semanas.
  3. `workOrderStatusAlertPush.createManyAndReturn({ data, skipDuplicates: true })` (Prisma 5.14+). **Solo las filas nuevas** son cruces por avisar. El `@@unique([workOrderId, statusChangedAt])` garantiza **una vez por cruce**, también con dos procesos a la vez. Si la OT sale del estado y vuelve, `statusChangedAt` cambia y es un cruce nuevo.
  4. Destinatarios: ADMIN, SA y RECEPTIONIST del tenant con la preferencia activa. **Un aviso agrupado** por destinatario y pasada.
- **Horario** (D-267, decidido por el usuario): solo con el taller abierto. Si el taller está cerrado según su `weeklySchedule` y `timeZone`, el paso 3 **no se ejecuta** y los cruces esperan (dentro de la ventana de 72 h) a la primera pasada con el taller abierto, donde salen **una sola vez**, agrupados. Un cierre de más de 72 h (vacaciones) pierde los cruces más antiguos: aceptado, el panel sigue mostrándolos.
- **Limpieza**: el cron diario a las 03:30 borra las filas de `WorkOrderStatusAlertPush` con `notifiedAt < now − 90 días`. Una OT borrada arrastra sus filas en cascada.

### 6.7 Limpieza de suscripciones (D-263, D-269)

| Caso | Qué pasa |
|---|---|
| 404, 410 o 403 del servicio push | Se borra la fila al momento |
| «Cerrar sesión» **explícito** | El front, **antes** de `clearToken()`, hace tres cosas: `DELETE /push/subscriptions { endpoint }` (máx. 3 s, sin bloquear el logout si falla), `subscription.unsubscribe()` y `registration.getNotifications()` → `close()` de cada una |
| El JWT caduca (401 en cualquier petición) | **La suscripción se mantiene** (D-269). El aviso es genérico (D-244) y tocarlo lleva al login |
| `DELETE` con el token ya caducado al pulsar «Cerrar sesión» (401) | `unsubscribe()` en el navegador igualmente. La fila del servidor se borra con el primer 404 o 410 |
| «Quitar» / «Quitar todos» en `/cuenta/app` | `DELETE /push/subscriptions/:id` / `…/all`, solo para las filas del propio usuario |
| Usuario borrado (`users.service.ts:201`, `tx.user.delete`) | `onDelete: Cascade` en `PushSubscription` y `UserPushPreference` |
| Usuario borrado con el JWT aún vivo (SEC-05) | `POST /push/subscriptions` y `PUT /push/preferences` comprueban que existe → 401. Los envíos solo buscan usuarios existentes |
| Dispositivo compartido (otro usuario inicia sesión) | El upsert por `endpoint` reasigna la fila **si las claves coinciden**; si no, 409 y el dispositivo se vuelve a suscribir (§6.2, D-270) |
| Fallos persistentes | Cron diario a las 03:30: borra si `failureCount ≥ 10` y `lastSuccessAt` (o `createdAt`) tiene más de 30 días |
| Más de 10 dispositivos por usuario | Al suscribir el 11.º, se borran los más antiguos |

---

## 7. Impacto técnico: service worker, cabeceras y modo app (T-0036, T-0038)

### 7.1 Service worker (D-255)

- `vite-plugin-pwa` con `strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'` → `dist/sw.js`, `manifest: false` (el manifiesto es dinámico), `injectRegister: false` y `registerType: 'prompt'`. Los globs del precache: `assets/**/*.{js,css,woff2,png,svg}` y `offline.html` (en `public/`). **No** se precachea `index.html`.
- `src/sw.ts`:
  - `precacheAndRoute(self.__WB_MANIFEST)` y `cleanupOutdatedCaches()`.
  - **Navegación** (`request.mode === 'navigate'`): red. Si falla, `offline.html` del precache. `denylist`: `/^\/api\//` y `/^\/tv\//`, que el SW no toca.
  - **`/api/*`** (incluidos `/api/public/*` y `/api/display/*`): sin ruta, así que la petición va directa al navegador, sin `respondWith`.
  - **Mensajes**: `{ type: 'SKIP_WAITING' }` → `self.skipWaiting()`.
  - **`push`** (T-0038): `event.data.json()` validado:
    - `v === 1` y `title` y `body` de tipo string ≤ 120.
    - `tag` ≤ 64. `icon` empieza por `/api/public/pwa/` o por `/icons/`; si no, se omite.
    - `url` = `safeInternalPath(url)`.
    - Luego `showNotification(title, { body, tag, icon, badge: '/icons/badge-72.png', data: { url } })`.
    - Si el payload no es válido, aviso genérico «Gestión Taller» · «Tienes un aviso nuevo» con `url: '/'`: un push sin notificación penaliza en Chrome y en iOS.
  - **`notificationclick`**: `close()` y `url = safeInternalPath(data.url)` otra vez. `clients.matchAll({ type: 'window', includeUncontrolled: true })`, **ignorando las ventanas con `pathname` que empieza por `/tv/`**. Si queda alguna ventana del mismo origen: `focus()` y `postMessage({ type: 'NAVIGATE', url })`, y la app navega con el router (si no responde, `navigate(url)`). Si no queda ninguna: `clients.openWindow(url)`.
  - **`safeInternalPath(u)`**: función compartida, en `shared/pwa/safe-internal-path.ts`, que importan el SW y el login:
    - Rechaza si `u` contiene `\` o caracteres de control (`/[\u0000-\u001f\u007f]/`).
    - `new URL(u, self.location.origin)` dentro de `try` y exige el mismo `origin`.
    - El `pathname` tiene que empezar por un prefijo de la lista: `/work-orders/`, `/asistente`, `/schedule`, `/workflow`, `/dashboard` o `/cuenta/app`.
    - Devuelve `pathname + search`. En cualquier otro caso devuelve `/`.
  - **`pushsubscriptionchange`**: no se gestiona (el SW no tiene el JWT, que vive en `localStorage`). El front resincroniza al arrancar (D-265).
- **Registro**: `shared/pwa/register-sw.ts`, desde `main.tsx`. Solo si `'serviceWorker' in navigator`, `isSecureContext` y `!location.pathname.startsWith('/tv/')`. Se registra en `/login` también, para que la PWA tenga la pantalla sin conexión. `registration.update()` corre al volver a la pestaña (`visibilitychange`) y cada 60 min.
- **Versión nueva**: con un SW en `waiting`, aparece el aviso (toast del ADR 0006) «Hay una versión nueva de la app» con la acción «Actualizar» → `postMessage SKIP_WAITING` y, en `controllerchange`, `location.reload()`.
- **`offline.html`**: HTML estático con estilos en línea y **sin JS**, en español: «Sin conexión», «La app necesita internet para funcionar. Comprueba la conexión y vuelve a intentarlo.» y «Reintentar», que es un `<a href="/">`. Sin logo del taller (el SW no sabe la clave).
- **Interruptor de emergencia** (SEC-41), documentado en `deployment-vps.md` y **probado en T-0039**:
  - Se publica un `sw.js` que hace `skipWaiting()`, `clients.claim()`, `self.registration.unregister()` y recarga los clientes (`client.navigate(client.url)`).
  - Alternativa desde Caddy: la cabecera `Clear-Site-Data: "storage"`. Borra también el token: todos tienen que volver a iniciar sesión.

### 7.2 Cabeceras de origen: `apps/frontend/server.cjs` (build en el VPS) **y** `docker/images/nginx.conf` (imagen de release)

Las dos sirven el front según el modo de despliegue: hay que tocar las dos.

| Ruta | `Cache-Control` | Otras |
|---|---|---|
| `/sw.js` | `no-cache` | `Content-Type: text/javascript; charset=utf-8` |
| `/index.html` y el fallback de la SPA | `no-cache` | — |
| `/offline.html` | `no-cache` | — |
| `/assets/*` (con hash) | `public, max-age=31536000, immutable` | Un `/assets/*` **inexistente → 404**, sin el fallback de la SPA (no puede quedar `index.html` cacheado como `immutable`) |
| `*.webmanifest` | — | `application/manifest+json` (añadir a `contentTypes` en `server.cjs:10`; nginx ya lo trae en `mime.types`) |

- `server.cjs`: ampliar `sendFile` (`:29`) para que reciba las cabeceras según la ruta. Si la ruta empieza por `/assets/` y no existe, 404 en vez de `index.html`. Tests con `node:test` en `apps/frontend` (como SEC-22).
- `nginx.conf`: `location = /sw.js`, `location = /index.html` y `location = /offline.html` con `add_header Cache-Control …`, y `location ^~ /assets/ { try_files $uri =404; add_header Cache-Control "public, max-age=31536000, immutable"; }`. Más casos en `nginx-routes.test.sh`.

### 7.3 Proxy Caddy: `docker/proxy/caddy/common.caddy`

- `:11` → `Permissions-Policy "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()"` (D-240).
- `:13` (Report-Only, D-173) → añadir `manifest-src 'self'` y dejar `worker-src 'self' blob:`. `img-src` ya admite `'self'`. `connect-src 'self'` no cambia: el navegador habla con el servicio push sin pasar por la página.
- La CSP aplicada (`:12`) no cambia.
- `http_side_on` (`:53`): quitar `/vite.svg` y añadir `/icons/*` si la TV usa el favicon genérico. `/api/display/*` ya cubre `logo.png` de la TV.
- Regenerar la config en línea del compose de instancia (D-176) con su `--check`.

### 7.4 Modo app

- `viewport-fit=cover` ya está (`index.html:6`). La barra superior y la inferior usan `env(safe-area-inset-*)`, y `overscroll-behavior-y: none` en `body` cuando `display-mode: standalone`.
- No hay botón atrás del navegador: la barra superior ya tiene `ChevronLeft` en las vistas de detalle (`topbar.tsx`). T-0036 comprueba que todas las rutas de detalle lo tienen en modo app.
- **Volver tras el login**: hoy `RequireAuth` no guarda la ruta de origen. T-0038 guarda en `sessionStorage['gestion_taller_after_login']` la ruta interna. Al entrar, el login la pasa por **`safeInternalPath`** (§7.1) y navega con el router (`navigate()`), nunca con `location.href`. `/login` no está en la lista de prefijos, así que nunca vuelve a sí mismo.

---

## 8. Dedicadas en LAN (`TALLER_TLS_MODE=internal`, `deployment-vps.md` §10.6, D-266)

- **Instalar y el SW exigen un contexto seguro**: cada móvil o PC tiene que **confiar en la raíz de la CA de Caddy** (procedimiento de §10.6). Sin ella, Chrome no registra el SW y no ofrece instalar. iOS exige además activar la confianza total del certificado.
- `APP_DOMAIN` con **nombre o IP fija**. El origen identifica la PWA: si cambia, hay que reinstalar y los avisos se pierden.
- En una red sin salida a Google, Chrome Android puede **no generar WebAPK** y crear un acceso directo con la insignia de Chrome. Funciona en modo app, pero T-0039 lo verifica y lo documenta.
- **Push**: el **servidor** necesita salida HTTPS (443) hacia los hosts de §6.4 y el **móvil**, conexión a internet (FCM o APNs). Sin salida a internet, no se configura VAPID: push queda oculto (D-243, principio 7 del ADR 0002).
- Si hay proxy corporativo de salida: fuera de v1. Se documenta como limitación: `web-push` va **sin `proxy`** (§6.1).
- **La clave del taller es un identificador público, no un secreto**: está en `start_url` y en el DOM, y Chrome la manda a Google con el manifiesto y los iconos al generar el WebAPK. También en LAN, si el móvil tiene salida.
- **SEC-43 · Raíz de la CA interna de Caddy**: no tiene restricción de nombres. Quien obtenga `caddy_data` puede suplantar **cualquier web** en los dispositivos que confían en esa raíz. Mitigación (documentada en `deployment-vps.md` por T-0039):
  - Instalarla solo en dispositivos del taller.
  - Quitarla del dispositivo al dar de baja a alguien.
  - Proteger `caddy_data` en las copias igual que la BD.
  - Preferir `auto` con un dominio real siempre que se pueda.

## 9. iPhone (iOS / iPadOS)

- **iOS 16.4 o posterior** para push. Solo con la app **añadida a la pantalla de inicio** y abierta desde el icono, y el permiso se pide siempre con un gesto del usuario.
- **Almacenamiento separado** de Safari: dentro de la PWA hay que volver a iniciar sesión. La marca llega por `start_url` (`k`, §4.2).
- **El icono no se actualiza** tras instalar: si el taller cambia el logo, hay que borrar y volver a añadir la app. Ajustes > Empresa lo dice junto al logo.
- iOS lee `apple-touch-icon` y `apple-mobile-web-app-title` **en el momento de añadir**: por eso se inyectan tras el login (§5.5).
- Chrome, Edge y Firefox en iOS usan WebKit. Desde 16.4 pueden «Añadir a pantalla de inicio», con las mismas limitaciones.

---

## 10. Criterios de aceptación por tarea

### T-0035 · Logo del taller (M)
- [ ] Migración aditiva con `TenantBranding` (§5.1). `prisma generate`. `node scripts/docs/generate.mjs`.
- [ ] `PUT /settings/logo` y `DELETE /settings/logo` con `@Roles(Role.ADMIN)`. R, AD y M reciben 403. El SA puede.
- [ ] Validación con tests (fixtures en memoria, generados con `sharp` en el test):
  - PNG, JPEG y WebP válidos → 200 y `logoVersion` +1.
  - SVG → 415. Un PDF renombrado a `.png` con `image/png` → 415. Un PNG declarado como `image/jpeg` → 415.
  - 2 MB + 1 byte → 413. 100×100 → 422. 5000×10 → 422.
  - Bomba de descompresión (PNG de 20000×20000 con cabecera válida) → 422 **antes de decodificar** (rechazo por `metadata()`) y sin agotar la memoria.
  - PNG con la cabecera bien pero los datos truncados o corruptos → 422 «No se ha podido leer la imagen», y el `warn` no contiene el mensaje de libvips ni bytes del fichero (test que captura el `Logger`).
  - Un multipart con dos partes (`logo` y otro campo) → 400 o 413 de `multer`, sin procesar.
  - 11.ª subida en una hora del mismo usuario → 429.
  - Dos subidas simultáneas → se procesan una detrás de otra (semáforo; test con un `sharp` simulado lento).
  - JPEG con EXIF GPS, y PNG con chunks `tEXt` e ICC → los derivados no llevan EXIF, XMP, ICC ni `tEXt`.
- [ ] Los derivados tienen el tamaño exacto de §5.4. El maskable y el de Apple son opacos con el fondo `#FFFFFF`.
- [ ] Aislamiento: el ADMIN del taller A no puede tocar ni leer el logo de B (el tenant sale del JWT; no hay id de tenant en la ruta).
- [ ] `GET /settings/appearance` devuelve `branding` y crea la fila con `appKey` de 24 caracteres `[A-Za-z0-9_-]`.
- [ ] `PATCH /settings/branding` con `appShortName` de 13 caracteres → 400.
- [ ] `GET /public/pwa/:key/logo.png` sirve el logo (lo necesita la barra). El manifiesto y los iconos pueden ir en T-0036.
- [ ] Front: subir con vista previa, «Quitar logo» con confirmación y el nombre corto, en Ajustes > Empresa. Sale el campo «URL del logotipo». El logo aparece en el `Brand` de la barra (plegada, desplegada y móvil). Sin logo, la barra queda como hoy.
- [ ] TV: `GET /display/:token/logo.png` y `shop.logoUrl` apuntando a ella. Casos:
  - Token revocado o inexistente → el mismo error que `/display/:token/today`.
  - Mismo limitador que `today`.
  - Cabecera `Cache-Control: private, max-age=86400`.
  - Sin logo subido: `companyLogoUrl` como respaldo solo si es `https:`. Con `http:` o `javascript:` → `logoUrl: null`.
- [ ] `companyLogoUrl` ya no está en `UpdateTenantSettingsDto`: un `PUT /settings` que la envíe no la cambia (test).
- [ ] `sharp` funciona en `docker build` de `apps/backend/Dockerfile` y `docker/images/backend.Dockerfile` (prueba manual: subir un logo con el stack de Docker en local).
- [ ] Changelog: «Ajustes > Empresa: el taller puede subir su logo, que aparece en la app y en la TV.»

### T-0036 · PWA instalable por taller (M)
- [ ] `GET /public/pwa/:key/manifest.webmanifest` con exactamente las claves de §5.3. Test: el JSON no contiene `tenantId`, CIF, correo, teléfono ni dirección.
- [ ] Clave con formato inválido → 404 sin consulta a la BD (spy de Prisma). Clave mal formada, clave inexistente, `logo.png` sin logo y `:file` desconocido dan el **mismo 404**: el test compara cuerpo y cabeceras, con `no-store`.
- [ ] 121 peticiones en 1 min desde la misma IP → 429 con `Retry-After` y `no-store`. Dos IPv6 del mismo /64 comparten contador. El mapa del limitador no pasa de su tope y expulsa las entradas caducadas, sin vaciarse entero.
- [ ] Caché según §5.3: `v` igual a la actual → `immutable`; `v` vieja o ausente → `public, max-age=300`. `ETag` y 304. `nosniff` presente aunque se llame a Nest directamente.
- [ ] Una segunda petición del mismo icono no consulta la BD (LRU).
- [ ] Script `pnpm tenant:app-key --rotate <tenantId>`.
- [ ] Front: los enlaces y la marca de §5.5 (con sesión, y en modo app sin sesión). `index.html` sin manifiesto, `lang="es"` y título «Gestión Taller». Iconos por defecto en `public/icons/`.
- [ ] «Instalar app» en el menú de usuario y en `/cuenta/app`, según §4.1 (Chrome y Edge con `beforeinstallprompt`, diálogo de pasos en iOS, oculto en standalone, sin soporte o por HTTP). Tests de Vitest de la lógica pura `installMode(env)` → `'prompt' | 'ios-steps' | 'installed' | 'unavailable'`.
- [ ] Arranque con `?k=` sin marca guardada → la carga y limpia la URL. Login en modo app con logo y nombre. Tests de Vitest de la lógica pura:
  - `k` en una pestaña normal → se ignora y se quita de la URL.
  - `k` mal formada → se ignora y se quita.
  - Un manifiesto con `icons[].src` externo no cambia las URLs de icono, que salen de la clave.
  - `name` de 500 caracteres → se recorta a 45.
  - Marca guardada con una `appKey` inválida → se descarta.
  - La petición del manifiesto se hace sin `Authorization`.
- [ ] SW (§7.1): no cachea `/api` (test: ninguna regla de Workbox casa con `/api/x`). Sin red, la navegación muestra `offline.html`, que no lleva `<script>` (test). Aviso de versión nueva con «Actualizar». No se registra en `/tv/*`.
- [ ] Cabeceras en `server.cjs` (tests `node:test`) y `nginx.conf` (`nginx-routes.test.sh`). `/assets/no-existe.js` → 404, no `index.html`. Caddy con `camera=(self)`, `manifest-src 'self'` y config de instancia regenerada (`--check` OK).
- [ ] Modo app: zonas seguras y botón atrás en todas las vistas de detalle.
- [ ] Lighthouse (o Chrome DevTools > Application > Manifest) sin errores de instalación, con la sesión iniciada en el stack de Docker en local con TLS `internal`.
- [ ] Changelog: «La app se puede instalar en el móvil y en el ordenador con el nombre y el logo del taller (menú de usuario > Instalar app).»

### T-0037 · Push: backend (M)
- [ ] Variables de §6.1. Sin ellas: arranca, `GET /push/config` → `{ enabled: false }`, `POST /push/subscriptions` → 503 y ningún envío (test con un `web-push` simulado y cero llamadas). Subject inválido → desactivado.
- [ ] Migración aditiva de §6.2, `prisma generate` y docs generadas.
- [ ] Endpoints de §6.3 con sus `@Roles`. Test de rol: cada uno de los 5 roles puede suscribirse. `PUT /push/preferences` con `ASSISTANT_APPROVAL_PENDING` siendo MECHANIC → 400.
- [ ] Lista blanca de §6.4. Test con: `https://fcm.googleapis.com/fcm/send/x` (OK), `https://web.push.apple.com/x` (OK), `https://wns2-par02p.notify.windows.com/w/?token=x` (OK), `http://fcm.googleapis.com/x`, `https://fcm.googleapis.com.evil.com/x`, `https://evilfcm.googleapis.com.attacker.io/x`, `https://127.0.0.1/x`, `https://[::1]/x`, `https://fcm.googleapis.com:8443/x`, `https://user@fcm.googleapis.com/x`, `https://xn--fcm-xxx.googleapis.com/x` y `https://fcm.googleapis.com./x` (todos 400). `https://fcm.googleapis.com:443/x` → OK.
- [ ] DTO de suscripción: sin `keys` o con `keys` como string → 400. `p256dh` que no decodifica a 65 bytes o no empieza por `0x04` → 400. `auth` que no decodifica a 16 bytes → 400.
- [ ] **Reasignación entre talleres** (D-270):
  - Suscribir el mismo endpoint como A (taller 1) y luego como B (taller 2) **con las mismas claves** → una sola fila, de B y del taller 2, con `failureCount`, `lastSuccessAt` y `deviceLabel` reiniciados. Un aviso para A no llega a ese endpoint.
  - Mismo endpoint con **claves distintas** → 409, y la fila de A queda intacta.
- [ ] Usuario borrado → sus filas desaparecen (cascada). Usuario borrado con un JWT válido → `POST /push/subscriptions` y `PUT /push/preferences` dan 401.
- [ ] `GET /push/subscriptions` solo devuelve las filas del propio usuario y la respuesta no contiene `endpoint`, `p256dh` ni `auth`. `DELETE /push/subscriptions/:id` con el id de otro usuario o de otro taller → 404 y la fila sigue. 21 `POST /push/subscriptions` en 1 min → 429.
- [ ] `flush()` con un evento de otro `tenantId` → no se envía y queda un `warn`.
- [ ] `topic` enviado ∈ {`a1`, `a2`, `m1`, `s1`, `t1`}. La `url` sale de la plantilla con un UUID validado. `grep -rn "rejectUnauthorized\|NODE_TLS_REJECT_UNAUTHORIZED" apps/backend/src` sin resultados. `web-push` se llama sin `proxy`.
- [ ] Los tres avisos, con los destinatarios y textos de §4.4 (tests por punto de enganche de §6.5, con el envío simulado):
  - Un mecánico confirma un borrador que requiere aprobación → avisos a ADMIN y SA, no a R ni a M.
  - Aprobar → aviso al autor. Rechazar → aviso al autor. Aprobación parcial con fallo → ninguno.
  - Cambiar el mecánico de una visita de X a Y → aviso a Y. Cambiar solo la hora → ninguno. Asignarse a sí mismo → ninguno. `autoPlan` con `apply` que mueve 3 visitas a Y → **un** aviso a Y.
  - Asignar mano de obra a Y → aviso a Y.
  - Preferencia desactivada → no se envía.
- [ ] Envío tras el commit: si la petición falla después de encolar (excepción en el controlador), no se envía nada. La latencia de la petición no depende del servicio push (test con un envío simulado de 5 s: la petición responde antes).
- [ ] Cron (§6.6): dos pasadas seguidas sobre el mismo cruce → un solo aviso. La OT cambia de estado y vuelve a cruzar → un aviso nuevo. Una OT vencida hace más de 72 h al desplegar → ninguno. Un cruce con el taller cerrado (p. ej. sábado) → un solo aviso en la primera pasada con el taller abierto (lunes); nada mientras está cerrado. Una OT de otro tenant no aparece en la lista del primero.
- [ ] Respuestas 404, 410 y 403 → suscripción borrada. 500 → `failureCount` +1. Cron de limpieza según §6.7.
- [ ] Ningún log contiene el endpoint completo, `p256dh`, `auth` ni el payload, tampoco cuando `web-push` lanza un `WebPushError` (test que captura el `Logger`).
- [ ] `deployment-vps.md` (§3 variables) y `.env.instance.example` (comentadas). `pnpm push:vapid-keys`.
- [ ] Changelog: «Interno: avisos push en el servidor (asistente por aprobar, asignaciones al mecánico y alerta de tiempo en estado).»

### T-0038 · Push: frontend (S/M)
- [ ] `/cuenta/app` («App y avisos», todos los roles) con los estados de §4.4. Sin `enabled`, la sección de avisos no aparece.
- [ ] «Activar avisos» solo con un gesto. Interruptores solo de los `kind` del rol. «Enviar aviso de prueba».
- [ ] SW: `push` y `notificationclick` (§7.1). `matchAll` ignora las ventanas `/tv/`. Un `icon` que no empieza por `/api/public/pwa/` ni por `/icons/` se omite. Un `tag` de más de 64 se rechaza.
- [ ] `safeInternalPath` (Vitest):
  - Devuelven `/`: `/\evil.com`, `/%5Cevil.com`, `/\t/evil.com`, `//evil.com`, `https://evil.com`, `javascript:alert(1)`, `/login`, `/settings/users` (fuera de la lista) y una cadena con `\u0000`.
  - Pasan intactas: `/work-orders/<uuid>`, `/asistente/por-aprobar` y `/schedule?date=2026-12-05`.
  - La usan el SW (en `push` y en `notificationclick`) y el login.
- [ ] «Cerrar sesión» explícito: `DELETE` + `unsubscribe()` + `getNotifications()` → `close()`, antes de borrar el token. Un 401 por JWT caducado **no** da de baja la suscripción (D-269). Resincroniza al arrancar y vuelve a suscribir si cambió la clave VAPID. Un 409 al suscribir → `unsubscribe()` y nueva suscripción.
- [ ] «Mis dispositivos» en `/cuenta/app`: lista con `deviceLabel` y fecha, «Quitar» y «Quitar todos» (con confirmación).
- [ ] Vuelta a la ruta del aviso tras el login (§7.4), con el router y pasando por `safeInternalPath`.
- [ ] Vitest de la lógica pura `pushState(env)` → `'unsupported' | 'ios-needs-install' | 'denied' | 'default' | 'granted-unsubscribed' | 'subscribed' | 'disabled-server'`.
- [ ] Changelog: «Avisos en el móvil: aprobaciones del asistente, trabajos asignados y alertas de tiempo en estado; cada uno se puede desactivar.»

### T-0039 · Seguridad, regresión y prueba en dispositivos (S/M)
- [ ] `security` revisa SEC-36 a SEC-43 (§12) sobre el código final: cerradas o aceptadas con su `D-NNN`.
- [ ] `qa`: regresión de login, barra, Ajustes > Empresa, TV por HTTPS y por HTTP (D-170), asistente y agenda.
- [ ] **Matriz de dispositivos** (guion en `log.md`, con resultado por celda):

| Caso | Android Chrome (actual) | iPhone Safari iOS 16.4+ | Escritorio Chrome (Win/macOS) |
|---|---|---|---|
| Login en navegador: sin opción de instalar ni logo | ✔ | ✔ | ✔ |
| Tras el login: «Instalar app» (aviso del navegador o pasos en iOS) | aviso | pasos | aviso |
| Icono y nombre del taller en la pantalla de inicio o el lanzador | ✔ | ✔ | ✔ |
| Abrir sin sesión: login con logo y nombre | ✔ | ✔ (primer arranque, por `k`) | ✔ |
| Micrófono del asistente en modo app | ✔ | ✔ | ✔ |
| Cámara: permiso concedible (`getUserMedia({video:true})` en la consola) | ✔ | ✔ | ✔ |
| Activar avisos y aviso de prueba | ✔ | ✔ (solo instalada) | ✔ |
| Los 3 avisos reales (por aprobar, asignación y alerta con límite de 5 min) | ✔ | ✔ | ✔ |
| Tocar el aviso abre la pantalla correcta (y tras el login, si no había sesión) | ✔ | ✔ | ✔ |
| «Cerrar sesión»: dejan de llegar avisos a ese dispositivo y se cierran los mostrados | ✔ | ✔ | ✔ |
| JWT caducado (sin cerrar sesión): siguen llegando avisos y tocarlo lleva al login | ✔ | ✔ | ✔ |
| «Quitar» un dispositivo desde otro: ese deja de recibir avisos | ✔ | ✔ | ✔ |
| Interruptor de emergencia del SW: tras publicarlo, el SW desaparece (DevTools > Application) | ✔ | ✔ | ✔ |
| Otro usuario en el mismo dispositivo: solo recibe los suyos | ✔ | — | ✔ |
| Modo avión: pantalla «Sin conexión» y «Reintentar» | ✔ | ✔ | ✔ |
| Desplegar una versión nueva: aviso «Actualizar» y recarga | ✔ | ✔ | ✔ |
| Cambiar el logo: el icono se actualiza (Android/escritorio) o hay que reinstalar (iOS) | ✔ | reinstalar | ✔ |

- [ ] **Dedicada en LAN**: stack con `TALLER_TLS_MODE=internal` y una IP fija. La raíz se instala en un Android y en un iPhone. Comprobar: instalación (anotar si es WebAPK o acceso directo), SW y modo sin conexión, push con salida a internet y, **sin** VAPID, la sección de avisos oculta.
- [ ] **Payload descifrado**: en un dispositivo de prueba, el aviso recibido (SW con `console.log` temporal o DevTools > Application > Push) no lleva matrícula, nombre ni teléfono. Solo los campos de §6.5.
- [ ] `deployment-vps.md`:
  - VAPID: generación y rotación (rotar invalida todas las suscripciones y los dispositivos vuelven a suscribirse al abrir). `WEB_PUSH_SUBJECT` como buzón de soporte, no un correo personal.
  - HTTPS obligatorio para instalar.
  - CA interna y SEC-43: solo en dispositivos del taller, quitarla en las bajas y proteger `caddy_data`.
  - Salida a 443 hacia los hosts push.
  - El interruptor de emergencia del SW y `Clear-Site-Data`.
- [ ] Changelog: «Interno: revisión de seguridad y prueba en dispositivos de la app instalable.»

---

## 11. Preguntas para el usuario

1. **¿Alertas de tiempo en estado fuera del horario del taller?** Una OT con un límite de 24 h puede cruzarlo de madrugada. **Resuelta (D-267): solo en horario**; los cruces con el taller cerrado se avisan una vez al abrir (ventana de 72 h, §6.6).
   - **(Recomendada)** Solo en horario del taller (`weeklySchedule` y `timeZone` de `TenantSettings`). Los cruces fuera de horario se envían juntos en la primera pasada con el taller abierto, si no han pasado 72 h. **← elegida**
   - A cualquier hora.
   - Las asignaciones y el asistente salen siempre al momento, porque los provoca una persona.

   El spec está escrito con la recomendada. Si se elige «a cualquier hora», solo cambia el paso de horario de §6.6.

## 12. Riesgos de seguridad

Los riesgos **SEC-36 a SEC-43** están en `docs/architecture/security.md`, revisados por `security` en T-0034 (APTO CON CAMBIOS, ya incorporados en este spec). En resumen: subida del logo (36), endpoint público por clave (37), SSRF del `endpoint` push (38), datos en los servicios push y *open redirect* (39), suscripciones huérfanas o cruzadas (40), SW con alcance `/` (41), cámara habilitada (42) y raíz de la CA interna de Caddy (43).

**Lo que verifica T-0039 sobre el código final:**
- **Logo**: validación antes de decodificar, una sola decodificación, semáforo y limitador, 422 sin mensaje de libvips y PNG sin metadatos.
- **Endpoints públicos**: el 404 idéntico, el limitador acotado (IPv6 /64), la caché según `v`, `nosniff` desde Nest y el logo de la TV con token y `private`.
- **Front `k`**: solo en modo app, con la regex, sin JWT y URLs montadas con la clave; la marca guardada se valida.
- **SSRF**: la lista blanca al suscribir y al enviar, sin `proxy` ni redirecciones y con TLS verificado.
- **Aislamiento push**: la reasignación solo con las mismas claves (409 si no), `flush()` por tenant y la lista de dispositivos sin endpoint.
- **Logs**: sin endpoint, claves, payload ni `WebPushError` entero.
- **Payload descifrado** en un dispositivo: sin datos personales.
- **SW**: `safeInternalPath`, `offline.html` sin JS, `/assets` inexistente → 404 e interruptor de emergencia probado.
- **Caddy**: `camera=(self)` y `manifest-src`.
- **Sesión**: solo «Cerrar sesión» da de baja (D-269).
- **LAN**: CA interna y SEC-43.
- **Docs** de despliegue.

## 13. Partición en tareas

Se mantiene la de D-241, con los criterios de §10. Orden: T-0035 → T-0036 → T-0038, con T-0037 en paralelo tras este spec y T-0039 al final. En el README de la épica, T-0035 pasa de «borrador» a «lista para afinar».

**Propuesta para `product/roadmap.md`** (pendiente de aprobación): en F5, «E-04 · App instalable por taller (PWA, logo y avisos push)», después de E-03.

---

## Decisiones para el LOG

| id | tipo | decisión | porqué | afecta |
|---|---|---|---|---|
| D-246 | arquitectura | Tabla nueva `TenantBranding` (1:1 con el tenant, creada de forma perezosa) con la clave pública, el nombre corto, `logoVersion` y el logo y sus iconos en `bytea`; siempre con `select` explícito | No ensucia `Tenant`. `TenantSettings` puede no existir, se lee sin `select` en muchos sitios y `GET /settings` la devuelve entera. En la BD entra en los backups y no necesita volumen | T-0035, T-0036 |
| D-247 | seguridad | Clave pública `appKey`: 18 bytes de `crypto.randomBytes` en base64url (24 caracteres), en claro y única. Regex `^[A-Za-z0-9_-]{24}$` antes de la BD. Rotación solo por script de soporte (`tenant:app-key --rotate`) | 144 bits impiden la enumeración. No es una credencial (solo da el nombre y los iconos) y el front la necesita. Rotar deja sin icono a las PWA instaladas hasta que se abren | T-0036 |
| D-248 | arquitectura | La clave y la marca llegan al front en `GET /settings/appearance` (bloque `branding`), no en el login | El login es público y genérico. `GET /me` existe (duplicado en `me.controller.ts` y `me/me.controller.ts`), pero solo devuelve el JWT decodificado. `appearance` ya trae la marca visual y se pide tras el login con cualquier rol | T-0035, T-0036 |
| D-249 | arquitectura | Manifiesto: `id` = `/app/<TenantBranding.id>`, `start_url` = `/?source=pwa&k=<appKey>`, `scope` = `/`, `display: standalone`, `lang: es`, `background_color` `#FFFFFF` y `theme_color` = `brandColor` | El `id` es estable aunque rote la clave y distinto por taller (un taller nunca actualiza la PWA de otro). `k` deja que el iPhone, sin almacenamiento compartido, muestre la marca en el primer arranque | T-0036 |
| D-250 | producto | Nombre de la app = `companyName` o `Tenant.name` (≤ 45). Nombre corto editable (≤ 12) en Ajustes > Empresa; por defecto, derivado | Android corta el nombre bajo el icono a ~12 caracteres. Los nombres de taller son largos | T-0035, T-0036 |
| D-251 | arquitectura | `<link rel=manifest>` y los enlaces de Apple se inyectan por JS: con sesión, o en modo app con la marca guardada. La marca (`gestion_taller_app_branding`) sobrevive al cerrar sesión y se sobrescribe al entrar otro taller. `index.html` no lleva manifiesto | Instalación solo tras el login (D-237). Login de la PWA con logo (D-245). No existe un manifiesto genérico al que Chrome pueda «actualizar» | T-0036 |
| D-252 | seguridad | Logo: PNG, JPEG o WebP; ≤ 2 MB; 128–4096 px por lado. Tipo declarado, firma y `metadata().format` coherentes **antes de decodificar**. `limitInputPixels` 4096², `failOn` por defecto (`'warning'`), `timeout` de 10 s y primer fotograma. Una sola decodificación a un intermedio ≤ 1024 px. Semáforo de 1 por proceso, 10 subidas por hora y usuario y `sharp.cache(false)`. `multer` en memoria (`files: 1`, `fields: 0`, `parts: 1`). Error de `sharp` → 422 «No se ha podido leer la imagen» sin mensaje de libvips en el log. PNG sin EXIF, XMP, ICC ni `tEXt`. Sin SVG. `sharp` fijado y revisado con `pnpm audit` en `/release-check` | Superficie mínima de parseo y ningún original servido. Evita agotar memoria o CPU. SVG puede llevar script. Mismo patrón que `assistant/lib/audio.ts` | T-0035 |
| D-253 | diseño | Derivados (todos del intermedio ≤ 1024): logo ≤ 512, iconos 192 y 512 transparentes, maskable 512 y Apple 180 sobre blanco `#FFFFFF` (logo en 288² y 148²) y favicon 32 (también en la pestaña tras el login). Sin logo, iconos por defecto estáticos del front | Zona segura del maskable (círculo del 80 %). iOS pinta de negro la transparencia. El blanco garantiza el contraste con cualquier logo | T-0035, T-0036 |
| D-254 | arquitectura | El logo se sirve por URLs versionadas: `/public/pwa/:key/logo.png` en la app (`immutable` solo si `v` es la actual; si no, `max-age=300`) y `/display/:token/logo.png` en la TV (la misma comprobación de token y revocación y el mismo limitador que `today`, con `private, max-age=86400`). `companyLogoUrl` queda obsoleta: sale de la UI y de `UpdateTenantSettingsDto`, se vacía al subir un logo y la TV la usa como respaldo solo si es `https:` y no hay logo subido. Cierra la mitad de SEC-10 | `<img>` no envía el JWT (va en `localStorage`). La TV por HTTP solo tiene `/api/display/*` (D-170) y no debe conocer la clave. Una URL libre en la TV era un riesgo | T-0035 |
| D-255 | arquitectura | SW con `vite-plugin-pwa` en `injectManifest` (Workbox): precache solo de los estáticos con hash y `offline.html`; navegación por red con `offline.html` si falla; sin rutas para `/api/*` ni `/tv/*`; no se registra en `/tv/*`; `registerType: 'prompt'` con aviso «Hay una versión nueva · Actualizar» | Nunca datos ni `index.html` viejos tras un despliegue. La TV por HTTP sigue igual. Al usuario no le recarga en mitad de un formulario | T-0036, T-0038 |
| D-256 | operativa | Cabeceras de origen en `server.cjs` **y** `docker/images/nginx.conf`: `no-cache` para `sw.js`, `index.html` y `offline.html`; `immutable` para `/assets/*`; MIME `application/manifest+json`. En Caddy: `camera=(self)` y `manifest-src 'self'` en la CSP Report-Only | El front se sirve de dos formas según el modo de despliegue. La CSP completa sigue en Report-Only (D-173) | T-0036 |
| D-257 | arquitectura | Push con `web-push` y VAPID por entorno: `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY` y `WEB_PUSH_SUBJECT` (las tres o ninguna). Si faltan o no son válidas: desactivado, aviso en el log y oculto en la UI; la app arranca | Regla 10 y ADR 0002: integración opcional, sin dominios ni valores por defecto | T-0037, T-0038 |
| D-258 | arquitectura | Modelos `PushSubscription` (`endpoint` único en todo el sistema; el upsert reasigna usuario y tenant **solo si `p256dh` y `auth` coinciden**, si no 409, y reinicia `failureCount`, `lastSuccessAt` y `deviceLabel`, D-270) y `UserPushPreference` (sin fila = activado), y el enum `PushKind` con 4 valores (por aprobar, resultado, asignación y alerta). DTO de claves anidado y validado: `p256dh` de 65 bytes que empieza por `0x04` y `auth` de 16 bytes | Un dispositivo compartido nunca recibe avisos del usuario anterior y un endpoint ajeno no se puede secuestrar. Una preferencia por cada aviso de D-239 | T-0037 |
| D-259 | seguridad | Lista blanca de hosts del `endpoint`: `fcm.googleapis.com`, `push.services.mozilla.com`, `push.apple.com` y `notify.windows.com` (el host exacto o un subdominio), solo `https` con el puerto vacío tras normalizar, sin IP, credenciales, punycode ni punto final, ≤ 1024. Se comprueba al suscribir y al enviar. `web-push` sin `proxy`, sin redirecciones y con TLS verificado (prohibidos `rejectUnauthorized: false` y `NODE_TLS_REJECT_UNAUTHORIZED`) | Evita la SSRF: el cliente elige la URL a la que hace POST el servidor | T-0037 |
| D-260 | arquitectura | Envío tras el commit: buffer por petición (`AsyncLocalStorage` + `PushFlushInterceptor`) que se vacía solo si el controlador termina sin error y descarta los eventos de otro tenant, y una cola en memoria (concurrencia 4) que no bloquea la respuesta. Sin outbox persistente. `topic` opaco (`a1`, `a2`, `m1`, `s1`, `t1`). La `url` la monta el servidor desde una plantilla con UUID validado. Nunca se registra el `WebPushError` entero | No avisa de cambios deshechos ni añade latencia. Perder un aviso si cae el proceso es aceptable: el panel es la fuente de verdad. Los servicios push no ven el nombre del aviso | T-0037 |
| D-261 | producto | El aviso de asignación sale cuando el mecánico de una visita o de una mano de obra pasa a ser otro usuario distinto del que actúa (al crear o al cambiar, incluidos el asistente y el «organizar el día» aplicado). Mover la hora sin cambiar el mecánico no avisa. Uno agrupado por destinatario y petición | Encaja con D-239 (asignados sí, citas movidas no) sin crear ruido | T-0037 |
| D-262 | arquitectura | Cron de la alerta cada 5 min. El cruce `(workOrderId, statusChangedAt)` va en la tabla `WorkOrderStatusAlertPush` (única, `createManyAndReturn` con `skipDuplicates`). Ventana de 72 h. Un aviso agrupado por destinatario. Limpieza a 90 días | Una vez por cruce, también con dos procesos. No toca `WorkOrder.updatedAt`. Sin avalancha al desplegar | T-0037 |
| D-263 | seguridad | Limpieza de suscripciones: se borran en 404, 410 y 403, en cascada con el usuario, con «Cerrar sesión» explícito (`DELETE` + `unsubscribe()` + cerrar las notificaciones, antes de borrar el token), desde «Mis dispositivos» (`GET /push/subscriptions` sin endpoint, `DELETE /push/subscriptions/:id` y `/all`) y por el cron diario (≥ 10 fallos y 30 días sin éxito). Se comprueba que el usuario existe al suscribir y al cambiar las preferencias (401). Máximo 10 por usuario y 20 `POST` por minuto | Sin avisos a bajas ni a otro taller. El JWT no se revoca (SEC-05) | T-0037, T-0038 |
| D-264 | diseño | «Instalar app» en el menú de usuario y en la página `/cuenta/app` («App y avisos», todos los roles, con las preferencias de avisos). Sin banner | Ajustes solo es de A/SA y el mecánico también instala. Un banner sería ruido en cada sesión | T-0036, T-0038 |
| D-265 | arquitectura | `pushsubscriptionchange` no se gestiona en el SW. El front reenvía la suscripción en cada arranque con sesión y se vuelve a suscribir si cambió la clave VAPID | El SW no tiene el JWT (`localStorage`). El upsert es idempotente | T-0038 |
| D-266 | operativa | Dedicadas en LAN: requisitos documentados de CA de confianza en cada dispositivo, `APP_DOMAIN` con nombre o IP fija y salida a 443 hacia los hosts push. Sin internet, no se configura VAPID. Proxy de salida fuera de v1 | Instalar y el SW exigen un contexto seguro de confianza. Push depende de servicios externos (principio 7) | T-0039 |
| D-267 | producto | La alerta de tiempo en estado por push sale solo con el taller abierto (`weeklySchedule` y `timeZone`); los cruces con el taller cerrado se avisan una vez, agrupados, en la primera pasada con el taller abierto. Ventana de 72 h. Asignaciones y asistente, siempre al momento | Decisión del usuario: nadie recibe avisos de madrugada ni en fin de semana. 72 h cubre un fin de semana; las asignaciones y el asistente los provoca una persona | T-0037 |
| D-268 | seguridad | Se mantiene WebP en los formatos del logo, con `sharp` fijado y revisado en `/release-check` | Muchos logos web vienen en WebP. La CVE de libwebp (2023-4863) está corregida en las versiones actuales y el riesgo residual lo cubre SEC-36 | T-0035 |
| D-269 | seguridad | La suscripción push solo se borra con «Cerrar sesión» explícito, en 404/410/403, por el cron o desde la lista de dispositivos; no al caducar el JWT | Si se borrase al caducar (1 día), los avisos se cortarían a diario. El aviso es genérico y abrirlo pide login | T-0037, T-0038 |
| D-270 | seguridad | Excepción acotada al invariante de tenant: el upsert de `PushSubscription` busca por `endpoint` global y solo reasigna si `p256dh` y `auth` coinciden (si no, 409) | Un endpoint es único por navegador y puede pasar de un usuario o taller a otro en un dispositivo compartido. Sin la comprobación, quien conozca un endpoint lo secuestraría | T-0037 |
