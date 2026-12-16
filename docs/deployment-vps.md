# Despliegue en VPS ARSYS con Docker

## Objetivo

Publicar `Gestion Taller` en un VPS limpio usando Docker: un proxy (Caddy) en el `:80` y el `:443`, frontend en `/`, API detrás de `/api` y PostgreSQL sin exposición pública. Arranca por HTTP (`TALLER_TLS_MODE=off`, `http://IP_PUBLICA/`) y pasa a HTTPS con dominio siguiendo §10.

## Artefactos incluidos

- `docker-compose.prod.yml`: topología de producción.
- `.env.prod.example`: plantilla de variables para el VPS.
- `docker/proxy/caddy/`: proxy público (Caddy), un fichero por modo de TLS (`off`, `auto`, `internal`, `external`) más `common.caddy` con las rutas y las cabeceras.
- `scripts/production/check-tls-prereqs.sh`: comprobaciones previas al paso a HTTPS (§10.1).
- `scripts/production/deploy.sh`: build + migraciones + arranque.
- `scripts/production/backup-db.sh`: backup PostgreSQL.
- `scripts/production/restore-db.sh`: restauración PostgreSQL.
- `scripts/production/rollback.sh`: rollback a un tag/commit anterior.
- `docker-compose.instance.yml` y `.env.instance.example`: despliegue **por imagen** firmada, sin build en el servidor (§12).

## 1. Preparar el VPS

Referencia recomendada: `Ubuntu 24.04 LTS`.

### Usuario y acceso

```bash
adduser deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh
chmod 700 /home/deploy/.ssh
```

Copiar la clave pública SSH al usuario `deploy` y deshabilitar autenticación por contraseña si aplica.

### Paquetes base

```bash
sudo apt update
sudo apt install -y ca-certificates curl git gnupg ufw
```

### Docker Engine + Compose plugin

```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list >/dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker deploy
```

Cerrar y abrir sesión SSH tras añadir el usuario al grupo `docker`.

### Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

Mantener cerrados `3000/tcp` y `5432/tcp`. Además de `ufw`, el firewall del panel de Arsys tiene que permitir 80 y 443 (TCP). HTTP/3 (UDP 443) está desactivado en el proxy: no hace falta abrir UDP.

## 2. Preparar el repositorio

```bash
sudo mkdir -p /opt/gestion-taller
sudo chown deploy:deploy /opt/gestion-taller
cd /opt/gestion-taller
git clone <REPO_URL> .
cp .env.prod.example .env.prod
```

Si el repositorio es privado, configurar una deploy key de solo lectura antes del `git clone`.

### Por qué no hay `.env` en el VPS

Las variables de producción viven en **`.env.prod`**, no en `.env`. `docker compose` solo lee `.env` por defecto, así que **todo comando a mano lleva `--env-file .env.prod`** (los scripts de `scripts/production/` ya lo pasan):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod ps
```

Sin `--env-file .env.prod` falla con «DATABASE_URL is required». No crees un `.env` para evitarlo: tendrías dos ficheros de secretos que se desincronizan.

### No levantes `docker-compose.yml` en el VPS

`docker-compose.yml` (sin `.prod`) es el compose de **desarrollo**: publica PostgreSQL (5432), la API (3000) y el frontend (8080) con credenciales de ejemplo. En el VPS solo se usan `docker-compose.prod.yml` (build) o `docker-compose.instance.yml` (imagen, §12). Un `docker compose up` sin `-f` en `/opt/gestion-taller` levantaría el de desarrollo y expondría la base de datos.

### No uses `docker compose down -v`

`-v` borra los volúmenes con nombre: `postgres_data` (**la base de datos**) y `caddy_data` (certificados, cuenta ACME y la CA interna del modo `internal`). Sin `caddy_data` Caddy vuelve a pedir el certificado; Let's Encrypt limita a 5 certificados iguales por semana, y en modo `internal` habría que reinstalar la raíz en cada equipo. Para parar: `docker compose -f docker-compose.prod.yml --env-file .env.prod down` (sin `-v`).

## 3. Configurar variables de producción

Editar `.env.prod` y sustituir todos los placeholders. Valores mínimos:

```dotenv
COMPOSE_PROJECT_NAME=gestion-taller
POSTGRES_DB=gestion_taller
POSTGRES_USER=gestion_taller
POSTGRES_PASSWORD=<PASSWORD_FUERTE>
DATABASE_URL=postgresql://gestion_taller:<PASSWORD_FUERTE>@postgres:5432/gestion_taller?schema=public
JWT_SECRET=<SECRETO_LARGO_Y_ALEATORIO>
JWT_EXPIRES_IN=15m
CORS_ALLOWED_ORIGINS=http://IP_PUBLICA
VITE_API_BASE_URL=/api
# Proxy y TLS (§10). off = HTTP como hasta ahora.
TALLER_TLS_MODE=off
APP_DOMAIN=gestion.example.com
BACKUP_DIR=backups
# Opcional: búsqueda automática de matrícula. Sin estas dos variables queda desactivada
# aunque el taller la tenga activada (`pnpm tenant:features`).
PLATE_LOOKUP_PROVIDER=rapidapi
PLATE_LOOKUP_API_KEY=<CLAVE_RAPIDAPI>
# Opcional: fluidos y capacidades por matrícula (§5.1). Sin URL, cada proveedor queda
# desactivado aunque el taller lo tenga permitido. TotalEnergies, sin definir (SEC-61, D-472).
FLUIDS_CASTROL_BASE_URL=https://www.castrol.com/castrol-global-oil-selector-maps/api/oil-selector-experience-api/api/v1
FLUIDS_MOTUL_GATEWAY_URL=https://gateway-apim.motul.com
FLUIDS_MOTUL_SITE_URL=https://www.motul.com
FLUIDS_IADA_URL=https://www.iada.es/apiSoapController_buscador_vehiculo.php
FLUIDS_IADA_REFERER=https://www.iada.es/buscador-de-lubricantes/
FLUIDS_IADA_SITE_URL=https://www.iada.es
FLUIDS_IMAGE_HOSTS=castrol.com,www.castrol.com,total-cdn-lmdb.afineo.io,www.iada.es,azupim01.motul.com
# Shell (T-0089), al activarla: FLUIDS_SHELL_BASE_URL (valor en .env.prod.example) y añadir s3.amazonaws.com/oats.packshots/ a FLUIDS_IMAGE_HOSTS
# Eni (T-0090), al activarla: FLUIDS_ENI_API_URL, FLUIDS_ENI_CUSTOMER y FLUIDS_ENI_SUBSCRIPTION_KEY (valores que da el usuario, nunca en el repo; solo si Castrol está configurado) y añadir cdn-oly-moa-customer-prod.azureedge.net/<prefijo del cliente>/ a FLUIDS_IMAGE_HOSTS
```

### Sesión (T-0064)

La sesión es un token de acceso corto (`JWT_EXPIRES_IN`, 15 min) que se renueva solo con un refresh opaco y rotativo en la cookie httpOnly `gt_refresh` (ADR 0010). Todas tienen valor por defecto en el compose; solo hace falta definirlas para cambiarlas. Duraciones con unidad `s`, `m`, `h` o `d`; un valor mal escrito impide arrancar el backend.

| Variable | Por defecto | Qué hace |
|---|---|---|
| `SESSION_IDLE_TTL` | `7d` | Sin «Recordarme»: inactividad máxima. La cookie es persistente (sobrevive a cerrar el navegador) y se renueva con cada uso (T-0075, D-427) |
| `SESSION_REMEMBER_TTL` | `30d` | Con «Recordarme»: se renueva con cada uso |
| `SESSION_APP_TTL` | `90d` | En la PWA instalada (la casilla viene marcada). También si la app se detecta en una renovación posterior al login (D-436) |
| `SESSION_ABSOLUTE_TTL` | `365d` | Tope de toda la sesión: pasado, hay que volver a entrar |
| `SESSION_COOKIE_SECURE` | `auto` | `auto` = `Secure` solo si la petición llega por HTTPS · `true` (recomendado con TLS activo: `auto` o `external`) · `false` |
| `SESSION_COOKIE_PATH` | `/api/auth` | Ruta de la cookie tal como la ve el navegador. Caddy quita el `/api`: no cambiarla salvo que cambie el proxy. Si no coincide, todos salen al recargar |

Con `TALLER_TLS_MODE=off`, la cookie viaja sin cifrar por la red (riesgo aceptado en `security.md`); se recomienda activar TLS (§10). Tras desplegar esta versión, cada dispositivo vuelve a iniciar sesión una vez.

> **Antes de desplegar la versión con T-0075:** si `.env.prod` fija `SESSION_IDLE_TTL=12h` (o cualquier `SESSION_*` o `JWT_EXPIRES_IN` distinto de los valores por defecto), esa línea pisa el compose; bórrala salvo que se quiera a propósito. Comprobación: `grep -E "SESSION_|JWT_EXPIRES" .env.prod`.
>
> **Antes de desplegar v0.6.0:** si `.env.prod` tiene `JWT_EXPIRES_IN=1d` (valor anterior de `.env.prod.example`), esa línea pisa los 15 min por defecto del compose. Cámbiala a `JWT_EXPIRES_IN=15m` o bórrala. Con TLS activo, fija también `SESSION_COOKIE_SECURE=true`.
>
> **Después de desplegar v0.6.0:** el login nuevo exige una cabecera que el frontend de v0.5.0 no envía. Un navegador o una PWA que aún tenga en caché la versión anterior y llegue a la pantalla de entrada verá «Petición no permitida»: hay que **cerrar la app o la pestaña del todo y volver a abrirla** (recargar no basta, el service worker es de tipo `prompt` y su aviso de versión nueva solo sale con la sesión iniciada). Ensayo sobre una copia de producción en el `/release-check` de v0.6.0.

### Avisos push (opcional)

Los avisos en el móvil (asistente por aprobar, trabajos asignados, alerta de tiempo en estado) necesitan tres variables en `.env.prod`. Las tres o ninguna: si falta alguna o no son válidas, los avisos quedan desactivados (un `warn` al arrancar, sin valores) y la app funciona igual. No tienen valor por defecto.

| Variable | Valor |
|---|---|
| `WEB_PUSH_VAPID_PUBLIC_KEY` | Clave pública VAPID (base64url, 65 bytes) |
| `WEB_PUSH_VAPID_PRIVATE_KEY` | Clave privada (base64url, 32 bytes). Es un secreto: solo en `.env.prod`, nunca en el repositorio ni en un compose |
| `WEB_PUSH_SUBJECT` | `mailto:<buzón de soporte>` o `https://<web de soporte>` |

- Generar el par (una vez por instalación, desde un clon del repositorio): `cd apps/backend && pnpm --silent push:vapid-keys`. Imprime las dos primeras líneas listas para pegar.
- **Rotar la clave** (solo si la privada se ha filtrado): genera un par nuevo, sustituye las dos variables y recrea el backend. Todas las suscripciones existentes dejan de valer: el servicio push responde 403/404/410 al primer envío y el backend las borra. Cada dispositivo se vuelve a suscribir solo al abrir la app con la sesión iniciada (detecta que la clave del servidor ha cambiado, D-265); mientras no la abra, no recibe avisos (en iPhone, hay que abrir la app instalada, no Safari).
- El subject viaja a los servicios push dentro del token VAPID. Usa un **buzón de soporte**, no un correo personal.
- El backend necesita **salida HTTPS (puerto 443)** a `fcm.googleapis.com` (Chrome, Edge Android, Samsung Internet), `*.push.services.mozilla.com` (Firefox), `*.push.apple.com` (Safari e iPhone) y `*.notify.windows.com` (Edge en Windows). No se admite proxy de salida. Sin esa salida los avisos no llegan, aunque estén configurados.
- **Sin proxy de salida** (SEC-38): los avisos usan un agente HTTPS propio, así que no pasan por `HTTPS_PROXY` aunque se defina `NODE_USE_ENV_PROXY=1` o `--use-env-proxy` (Node ≥ 22.21). Tampoco definas `NODE_TLS_REJECT_UNAUTHORIZED` en el backend: `/release-check` lo comprueba.
- Las variables se pasan al contenedor del backend desde `docker-compose.prod.yml` y `docker-compose.instance.yml` (vacías = desactivado). Tras cambiarlas hay que recrear el backend.
- El navegador solo ofrece avisos en un contexto seguro (HTTPS o `localhost`): ver §10.

Las claves de proveedores externos solo van en `.env.prod` (no versionado), nunca en los `docker-compose*.yml`.

`CORS_ALLOWED_ORIGINS` debe incluir el origen público exacto, con protocolo, y admite varios separados por comas. Mientras no exista dominio, usar `http://IP_PUBLICA`. En producción el backend **solo** acepta esos orígenes (`CORS_ALLOW_PRIVATE_NETWORKS=false` por defecto en el compose): `localhost` y las IP privadas ya no se admiten solas. Un origen no permitido recibe 403.

Variables del proxy y del backend (todas opcionales; el valor por defecto entre paréntesis):

| Variable | Uso |
|---|---|
| `TALLER_TLS_MODE` (`off`) | `off`: HTTP. `auto`: certificado de Let's Encrypt para `APP_DOMAIN`. `internal`: CA interna de Caddy (instalaciones en LAN, §10.6). `external`: detrás de un proxy TLS del cliente |
| `APP_DOMAIN` | Dominio público. Obligatorio en `auto` (no puede ser una IP) e `internal` |
| `TALLER_HTTPS_REDIRECT` (`on`) | `off` = fase de prueba: HTTPS disponible pero sin redirigir HTTP |
| `TALLER_HSTS_MAX_AGE` (`300`) | Segundos de HSTS. Se sube por fases (§10.4) |
| `TALLER_ACME_CA` (Let's Encrypt producción) | `https://acme-staging-v02.api.letsencrypt.org/directory` para probar sin gastar límites |
| `TALLER_TRUSTED_PROXIES` (`private_ranges`) | Solo `external`: IP o CIDR del proxy del cliente cuyo `X-Forwarded-*` se acepta. Con `private_ranges`, un equipo de la LAN puede falsear `X-Forwarded-For` y esquivar el límite por IP del login (el límite por cuenta sigue valiendo; T-0042, riesgo aceptado): fija la IP del proxy siempre que se pueda |
| `HTTP_PORT` / `HTTPS_PORT` (`80` / `443`) | Puertos que publica el proxy |
| `TRUST_PROXY` (`1`) | Saltos de proxy que el backend acepta en `X-Forwarded-*` (`2` en `external`) |
| `CORS_ALLOW_PRIVATE_NETWORKS` (`false`) | `true` solo en dedicadas en LAN que entran por IP privada cambiante |

## 4. Primer despliegue

Desde `/opt/gestion-taller`:

```bash
bash scripts/production/deploy.sh --env-file .env.prod
```

El script realiza:

1. validación del `docker-compose.prod.yml`
2. pull de imágenes base
3. build de backend y frontend
4. comprobación de las variables del proxy (`TALLER_TLS_MODE`, `APP_DOMAIN`, origen `https` en CORS) y `caddy validate` de la configuración **antes** de sustituir el proxy
5. arranque de PostgreSQL
6. ejecución explícita de `prisma migrate deploy`
7. arranque de backend y frontend, y recreación del proxy

## 5. Validación inicial

Verificar salud de la API **por la red interna** (el proxy no publica `/api/health` ni `/api/internal*`: responde 404, D-080):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend \
  node -e "require('http').get('http://127.0.0.1:3000/health',r=>r.pipe(process.stdout))"
```

Debe responder `{"status":"ok","version":"dev"}` (en modo build la versión es `dev`; con imágenes, la del tag).

Verificar también:

- `http://IP_PUBLICA/` carga el frontend.
- `curl -sI http://IP_PUBLICA/api/` responde el backend a través del proxy, y `curl -sI http://IP_PUBLICA/api/health` da 404.
- `http://IP_PUBLICA:3000` no es accesible desde Internet.
- `http://IP_PUBLICA:5432` no es accesible desde Internet.

Crear el primer taller con el script de alta (ver [§5.1](#51-alta-de-talleres-y-features-hasta-f-platform)). El registro público (`/api/auth/register`) está desactivado y responde 404.

### 5.1 Alta de talleres y features (hasta F-PLATFORM)

Mientras no exista la plataforma (ADR 0003), el proveedor da de alta los talleres y activa sus features con scripts que se ejecutan dentro del contenedor del backend. Valen igual para el SaaS que para una instancia dedicada. Desde `/opt/gestion-taller`:

```bash
DC="docker compose --env-file .env.prod -f docker-compose.prod.yml"

# Alta: crea el tenant y su usuario principal SUPERADMIN en una sola transacción.
# Sin --ask-password genera una contraseña aleatoria y la muestra UNA vez: guárdala y entrégasela al taller.
$DC run --rm backend pnpm tenant:create --name "Taller Norte" --email dueno@tallernorte.es [--display-name "Ana"] [--ask-password]

# Ver los talleres con sus features y su número de usuarios.
$DC run --rm backend pnpm tenant:features --list

# Activar o desactivar la consulta de matrícula (plateLookupAllowed) de un taller.
$DC run --rm backend pnpm tenant:features --tenant <tenantId> --plate-lookup on|off

# Activar o desactivar la parte de IA del asistente de voz (voiceAiAllowed: voz a texto en la nube
# e interpretación con LLM). Sin ella el taller tiene el asistente básico (navegador o texto + fichajes).
$DC run --rm backend pnpm tenant:features --tenant <tenantId> --voice-ai on|off

# Activar o desactivar «Fluidos y capacidades» por matrícula (fluidsLookupAllowed) de un taller.
$DC run --rm backend pnpm tenant:features --tenant <tenantId> --fluids-lookup on|off

# Rotar la clave pública de la app instalable (PWA) de un taller (§10.9).
$DC run --rm backend pnpm tenant:app-key --rotate <tenantId>
```

- `--plate-lookup`, `--voice-ai` y `--fluids-lookup` se pueden combinar en la misma llamada; hace falta al menos una. `--list` muestra el id, el nombre y, por taller, `plateLookupAllowed`/`plateLookupEnabled`, `voiceAiAllowed` y `fluidsLookupAllowed`/`fluidsLookupEnabled`.
- `voiceAiAllowed` nace a `false` en todos los talleres (también en los existentes); se activa con este script al taller que la tenga contratada (D-096, D-103).
- **Fluidos y capacidades** (F-FLUIDS, D-413) necesita tres cosas: el permiso del plan (`fluidsLookupAllowed`, nace a `false`; se activa con `--fluids-lookup on`), que el taller lo encienda en **Ajustes → Integraciones** (`fluidsLookupEnabled`, columna de `--list`) y las variables `FLUIDS_*` en `.env.prod` (§3 y `.env.prod.example`): un proveedor sin su URL queda desactivado y la tarjeta lo indica. TotalEnergies se deja sin definir mientras su WAF responda 403 (SEC-61, D-472). Motul necesita las dos `FLUIDS_MOTUL_*` y `azupim01.motul.com` en `FLUIDS_IMAGE_HOSTS` para sus imágenes (T-0088). Tras cambiar `.env.prod`, vuelve a ejecutar `deploy.sh` para que el backend las cargue.

- La contraseña nunca se pasa por argumento (quedaría en el historial). Con `--ask-password` se pide dos veces por teclado, sin eco, con un mínimo de 8 caracteres.
- Si el email ya existe, el script falla sin crear nada.
- `ALLOW_PUBLIC_SIGNUP` **no** se define en producción. Solo sirve para el desarrollo local.

## 6. Flujo de actualización manual por tags

### Preparación local

1. validar cambios localmente
2. crear y publicar un tag de release

Ejemplo:

```bash
git tag v0.1.0
git push origin v0.1.0
```

### Despliegue en VPS

```bash
cd /opt/gestion-taller
git fetch --tags --prune
git checkout v0.1.0
bash scripts/production/backup-db.sh --env-file .env.prod
bash scripts/production/deploy.sh --env-file .env.prod
```

Terminar con smoke test:

```bash
curl -sI https://<dominio>/ | head -1      # o http://IP_PUBLICA/ si sigue en TLS_MODE=off
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
```

## 7. Backup y restauración

### Backup manual

```bash
bash scripts/production/backup-db.sh --env-file .env.prod
```

Opcionalmente:

```bash
bash scripts/production/backup-db.sh --env-file .env.prod --output backups/pre-release-v0.1.0.sql.gz
```

### Restaurar backup

```bash
bash scripts/production/restore-db.sh --env-file .env.prod --backup backups/pre-release-v0.1.0.sql.gz
```

La restauración detiene temporalmente backend/frontend/proxy, recrea la base y vuelve a arrancar la aplicación.

## 8. Rollback

### Rollback solo de código

```bash
bash scripts/production/rollback.sh --env-file .env.prod --ref v0.0.9
```

### Rollback de código + base de datos

```bash
bash scripts/production/rollback.sh \
  --env-file .env.prod \
  --ref v0.0.9 \
  --restore-db backups/pre-release-v0.0.9.sql.gz
```

Usar rollback con restauración cuando la release nueva haya aplicado una migración incompatible o haya corrompido datos.

## 9. Backup diario

Ejemplo con `cron` para el usuario `deploy`:

```bash
crontab -e
```

Entrada diaria a las 03:00 UTC:

```cron
0 3 * * * cd /opt/gestion-taller && bash scripts/production/backup-db.sh --env-file .env.prod >/tmp/gestion-taller-backup.log 2>&1
```

La rotación y copia externa de backups quedan como siguiente fase recomendada.

## 10. Paso a HTTPS (dominio y certificado)

El proxy es Caddy en todos los modos (D-169). Con `TALLER_TLS_MODE=off` (por defecto) sirve HTTP en el 80 como el nginx anterior; con `auto` pide y renueva solo el certificado de Let's Encrypt para `APP_DOMAIN`, redirige HTTP a HTTPS y sirve HTTP/2. El frontend usa `/api` relativo: **no hay que reconstruirlo**. HTTPS es necesario para el micrófono del asistente de voz (el navegador solo da `getUserMedia` en contexto seguro).

**Quién tiene el 443:** en este VPS, el taller (D-168). La plataforma se despliega en otro VPS (§11.8).

### 10.1 Comprobaciones previas

En el VPS, con la versión nueva ya en el checkout:

```bash
bash scripts/production/check-tls-prereqs.sh --env-file .env.prod --public-ip <IP_PUBLICA>
```

Comprueba `APP_DOMAIN`, el origen `https` en CORS, el DNS (A, AAAA y CAA), que nada ajeno al proxy ocupa el 80 o el 443, `ufw` y la versión de Compose; termina con `FAIL` si algo impide el certificado. Lo que no puede ver desde dentro (el firewall de Arsys) lo imprime como comandos para ejecutar **desde otra red**: `nc -vz <dominio> 443` debe dar `succeeded` cuando el proxy escucha (`Connection refused` = llega al host pero nada escucha; *timeout* = un firewall descarta).

### 10.2 Preparar `.env.prod`

```dotenv
APP_DOMAIN=gestion.example.com
# Transición: https y http a la vez. El http se quita al final (10.4).
CORS_ALLOWED_ORIGINS=https://gestion.example.com,http://gestion.example.com
```

Con `TALLER_TLS_MODE=off` el **443 ya queda publicado** (sin certificado) para que el cambio de modo solo recree el proxy. `deploy.sh` avisa si `APP_DOMAIN` está y falta `https://<APP_DOMAIN>` en `CORS_ALLOWED_ORIGINS`: sin él, todo `POST/PATCH/PUT/DELETE` del navegador por HTTPS recibe 403.

### 10.3 Procedimiento

1. **Backup**: `bash scripts/production/backup-db.sh --env-file .env.prod`.
2. **Desplegar la versión** con `TALLER_TLS_MODE=off` (§6). Todo sigue por HTTP.
3. **Certificado de prueba sin redirección.** En `.env.prod`:
   ```dotenv
   TALLER_TLS_MODE=auto
   TALLER_HTTPS_REDIRECT=off
   TALLER_ACME_CA=https://acme-staging-v02.api.letsencrypt.org/directory
   ```
   y recrea solo el proxy:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-deps --force-recreate proxy
   docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f proxy   # "certificate obtained successfully"
   echo | openssl s_client -connect <dominio>:443 -servername <dominio> 2>/dev/null | openssl x509 -noout -issuer
   ```
   El emisor dice `(STAGING)`. Los usuarios siguen por HTTP. Si no llega el certificado, el proxy sigue sirviendo HTTP: revisa los logs y 10.1.
4. **Certificado real.** Quita la línea `TALLER_ACME_CA` y recrea el proxy igual. Comprueba `https://<dominio>/` en el navegador (candado válido).
5. **Probar por HTTPS** sin forzar a nadie: login, una OT, un PDF, el micrófono del asistente y la TV (10.5) por `https` y por `http`.
6. **Activar la redirección**: quita `TALLER_HTTPS_REDIRECT=off` y recrea el proxy. `http://<dominio>/` responde 302 a `https://`, salvo la vista TV (10.5).

### 10.4 Después del cambio

- **HSTS por fases.** Empieza en 300 s. Tras unos días sin problemas: `TALLER_HSTS_MAX_AGE=86400`; tras unas semanas: `31536000`. Recrea el proxy en cada cambio. Mientras sea corto, la vuelta atrás a HTTP funciona en minutos.
- **CORS solo `https`.** Pasadas unas semanas, deja `CORS_ALLOWED_ORIGINS=https://<dominio>` y despliega. Hasta entonces **no lo quites**: es lo que permite volver a HTTP.
- El certificado se renueva solo (Caddy, unos 30 días antes de caducar) y vive en el volumen `caddy_data`: no uses `down -v` (§2).

### 10.5 Pantallas TV

La vista TV (`/tv/<token>`) funciona por **HTTPS y por HTTP** (D-170): en el lado HTTP solo se sirven sin redirección `GET`/`HEAD` de `/tv/*`, `/assets/*`, `/icons/*`, `/favicon.ico` y `/api/display/*`; el login y el resto de la API redirigen a HTTPS.

- Lo normal: la Raspberry abre `https://<dominio>/tv/<token>` (el enlace que copia la app ya es `https`).
- Respaldo si el HTTPS falla en ese equipo: **`http://<IP_PUBLICA>/tv/<token>`**. Por IP y no por dominio: un Chromium que ya visitó el dominio por HTTPS recibió HSTS y convierte `http://<dominio>` en `https` sin dejar saltarse un error de certificado; HSTS no se aplica a una IP.
- Por HTTP el token y los datos del tablero viajan en claro, como hasta ahora (riesgo aceptado en SEC-06).

### 10.6 Instalaciones en LAN sin dominio (`internal`)

Para una dedicada en la red del taller: `TALLER_TLS_MODE=internal` y `APP_DOMAIN` = el nombre o la IP fija del servidor en la LAN (p. ej. `taller.lan` o `192.168.1.20`), con `CORS_ALLOWED_ORIGINS=https://<ese nombre>`. Caddy firma el certificado con su propia CA; cada equipo que abra la app tiene que confiar en su raíz **una vez**:

```bash
docker compose -f <compose> --env-file <env> cp proxy:/data/caddy/pki/authorities/local/root.crt ./taller-root.crt
```

- **Windows**: doble clic → Instalar certificado → Equipo local → «Entidades de certificación raíz de confianza».
- **macOS**: Acceso a Llaveros → Sistema → arrastrar el fichero → «Confiar siempre».
- **Android**: Ajustes → Seguridad → Cifrado y credenciales → Instalar certificado → Certificado de CA.
- **iOS/iPadOS**: abrir el fichero, instalar el perfil y activarlo en Ajustes → General → Información → Ajustes de confianza de certificados.
- **Raspberry Pi (Chromium)**: Chromium usa su propio almacén (NSS), no basta con `update-ca-certificates`:
  ```bash
  sudo apt install libnss3-tools
  certutil -d sql:$HOME/.pki/nssdb -A -t "C,," -n taller-ca -i taller-root.crt
  ```

La raíz dura 10 años y vive en `caddy_data`: si se borra el volumen hay que repetir la instalación en todos los equipos. Sin instalarla, el navegador muestra un aviso y el micrófono no funciona.

Con la raíz instalada, la app también se puede **instalar** (PWA, §10.9) en esos equipos; sin ella, Chrome no registra el service worker ni ofrece instalar, y en iPhone además hay que activar la confianza total del certificado. Pon `APP_DOMAIN` con un nombre o una IP **fija** (con una IP, el certificado la lleva en el SAN y el proxy la usa aunque el navegador no mande SNI): si cambia, la app instalada deja de valer y hay que reinstalarla. **Riesgo de la raíz (SEC-43)**: la CA interna de Caddy no tiene restricción de nombres. Quien obtenga `caddy_data` (o comprometa el servidor del taller) puede firmar certificados para **cualquier web**, y los dispositivos que confían en esa raíz los aceptarían. Por eso:
- Instálala solo en dispositivos del taller, no en móviles personales.
- Quítala del dispositivo al dar de baja a alguien (Android: Ajustes → Seguridad → Credenciales de confianza → Usuario; iOS: borra el perfil en Ajustes → General → VPN y gestión de dispositivos).
- Protege `caddy_data` en las copias igual que la BD.
- Siempre que el taller tenga un dominio real, usa `auto` en lugar de `internal`.

### 10.7 Detrás de un proxy del cliente (`external`)

Si el cliente ya termina TLS en su propio proxy: `TALLER_TLS_MODE=external`, `TALLER_TRUSTED_PROXIES=<IP del proxy del cliente>` (no dejes `private_ranges` si hay otros equipos en esa red: cualquiera de ellos podría falsear `X-Forwarded-Proto`) y `TRUST_PROXY=2`. Caddy sirve HTTP, envía HSTS y no redirige: la redirección la hace el proxy del cliente.

### 10.8 Vuelta atrás a HTTP (un paso)

Después de editar `.env.prod` y antes de **cualquier** recreación manual del proxy (también en los pasos de abajo), valida la configuración (un modo mal escrito, p. ej. `Auto`, deja el proxy reiniciándose y caen el 80 y el 443):

```bash
DC="docker compose -f docker-compose.prod.yml --env-file .env.prod"
MODE=$(sed -n 's/^TALLER_TLS_MODE=//p' .env.prod)
$DC run --rm --no-deps proxy caddy validate --config "/etc/caddy/${MODE:-off}.Caddyfile" --adapter caddyfile
```

(`deploy.sh` ya lo hace, junto con la comprobación de las variables.)

**Vuelta atrás recomendada (el HTTPS no funciona bien pero el certificado sí está):** quedarse en `auto` sin redirigir y **borrar el HSTS** de los navegadores:

```bash
grep -q '^TALLER_HTTPS_REDIRECT=' .env.prod && sed -i 's/^TALLER_HTTPS_REDIRECT=.*/TALLER_HTTPS_REDIRECT=off/' .env.prod || echo 'TALLER_HTTPS_REDIRECT=off' >> .env.prod
grep -q '^TALLER_HSTS_MAX_AGE=' .env.prod && sed -i 's/^TALLER_HSTS_MAX_AGE=.*/TALLER_HSTS_MAX_AGE=0/' .env.prod || echo 'TALLER_HSTS_MAX_AGE=0' >> .env.prod
$DC up -d --no-deps --force-recreate proxy
```

Todo vuelve a funcionar por HTTP y el 443 sigue respondiendo, así que los navegadores que ya tenían HSTS entran por HTTPS y reciben `max-age=0`, que lo borra.

**Vuelta atrás total a `off`** (sin certificado, o cuando el HSTS anterior ya ha caducado):

```bash
grep -q '^TALLER_TLS_MODE=' .env.prod && sed -i 's/^TALLER_TLS_MODE=.*/TALLER_TLS_MODE=off/' .env.prod || echo 'TALLER_TLS_MODE=off' >> .env.prod
$DC up -d --no-deps --force-recreate proxy
```

En `off` el 443 no responde: un navegador con HSTS vigente no podrá entrar hasta que caduque. Por eso el HSTS empieza en 300 s y solo se sube cuando el HTTPS lleva días estable (10.4).

Ninguna de las dos toca backend, frontend ni base de datos. Requisito: `http://<dominio>` sigue en `CORS_ALLOWED_ORIGINS` (10.4). La redirección es 302 (no se cachea). `rollback.sh --ref <tag anterior>` devuelve además el nginx antiguo en el 80; los volúmenes de Caddy quedan sin uso.

### 10.9 App instalable (PWA) y service worker

- **Exige HTTPS** (`auto`, `internal` con la raíz instalada, o `external`). Por HTTP la app funciona igual, pero no se puede instalar y no se registra el service worker.
- Con la sesión iniciada, el menú de usuario ofrece **«Instalar app»** (Chrome y Edge) o los pasos de «Añadir a pantalla de inicio» (iPhone). La app instalada lleva el nombre y el logo del taller (Ajustes > Empresa).
- El manifiesto y los iconos se sirven en `/api/public/pwa/<clave>/…` con una clave pública del taller. Para cambiarla (soporte, p. ej. si se ha difundido por error):
  ```bash
  $DC run --rm backend pnpm tenant:app-key --rotate <tenantId>
  ```
  Las apps ya instaladas se quedan sin icono hasta que se abren con la sesión iniciada.
- Cabeceras: `sw.js`, `index.html` y `offline.html` van con `no-cache`, y `/assets/*` con `immutable` (un `/assets/*` que no existe da 404). Tras un despliegue, la app avisa «Hay una versión nueva de la app» con el botón **Actualizar**.
- **Interruptor de emergencia** (SEC-41; se prueba en T-0039). Si un service worker defectuoso deja la app rota en los dispositivos, añade este bloque en `(app)` de `docker/proxy/caddy/common.caddy`, **antes** de `handle_path /api/*`, y recrea el proxy (en instalaciones por imagen va en una release, porque el compose de instancia lleva la config en línea):
  ```caddy
  @sw_kill path /sw.js
  handle @sw_kill {
  	header Content-Type "text/javascript; charset=utf-8"
  	header Cache-Control "no-cache"
  	respond `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>e.waitUntil((async()=>{await self.registration.unregister();for(const k of await caches.keys())await caches.delete(k);for(const c of await self.clients.matchAll({type:'window'}))c.navigate(c.url).catch(()=>{})})()))` 200
  }
  ```
  Cada dispositivo, al abrir la app, instala este `sw.js`. El nuevo SW sustituye al defectuoso y hereda sus ventanas: se da de baja, borra las cachés y recarga solo esas ventanas. Después, la página vuelve a registrar `/sw.js`, pero ese registro no controla la página: se da de baja sin recargar, así que no hay bucle (por eso el bloque **no** lleva `clients.claim()`). Déjalo publicado unas semanas y después quítalo.
- **Último recurso**: `Clear-Site-Data` borra el SW, las cachés y también la sesión (`localStorage`). Ponlo **solo en una ruta concreta** que visiten los dispositivos afectados (en `(app)`, antes de `handle_path /api/*`), nunca en todo el sitio (si no, nadie podría mantener la sesión iniciada):
  ```caddy
  @site_reset path /reset
  handle @site_reset {
  	header Clear-Site-Data "\"storage\""
  	header Cache-Control "no-store"
  	respond "Datos de la app borrados en este dispositivo. Vuelve a abrir la app e inicia sesión." 200
  }
  ```
  Quítalo en cuanto se recuperen los dispositivos afectados: cualquier enlace a `/reset`, también desde otra web, cierra la sesión de quien lo abra.
- **Desarrollo**: para probar la PWA en local, `VITE_API_BASE_URL=/api pnpm dev` (Vite reenvía `/api` al backend en `localhost:3000`, mismo origen).

## 11. Plataforma del proveedor

La plataforma (`apps/platform-*`) se despliega con su propio compose (`docker-compose.platform.yml`, proyecto `gestion-plataforma`), sin tocar los pasos anteriores del taller. **Va en un VPS distinto del taller** (D-168, §11.8): desde T-0021 el proxy del taller ocupa el 80 y el 443. Diseño y variables: [`docs/architecture/platform.md`](architecture/platform.md).

### 11.1 Requisitos

- **DNS:** un subdominio propio (p. ej. `plataforma.<tu-dominio>`) con un registro A hacia la IP del VPS.
- **DNS del host público de las instancias (`/v1`)**: un segundo subdominio (p. ej. `instancias.<tu-dominio>`) con su propio registro A hacia la misma IP. Lo crea el usuario; sin él, Caddy no puede obtener su certificado y las instancias no pueden registrarse. Va en `PLATFORM_PUBLIC_URL` y **no lleva lista blanca de IP** (las instalaciones de los clientes llegan desde cualquier sitio).
- **Puerto 443 libre.** La plataforma no publica el 80 y obtiene el certificado por TLS-ALPN-01 en el 443. Abre el 443 en el firewall (`sudo ufw allow 443/tcp`). En el VPS del taller el 443 ya está ocupado por su proxy: ver §11.8.
- **Usuario y directorio propios**, separados de `deploy` y `/opt/gestion-taller`:

```bash
sudo adduser --disabled-password --gecos "" plataforma
sudo usermod -aG docker plataforma
sudo mkdir -p /opt/gestion-plataforma && sudo chown plataforma:plataforma /opt/gestion-plataforma
sudo -iu plataforma git clone <URL_DEL_REPO> /opt/gestion-plataforma   # o el mismo método que el taller
```

### 11.2 Configuración

```bash
cd /opt/gestion-plataforma
cp .env.platform.example .env.platform && chmod 600 .env.platform
```

Rellena todos los `CAMBIAR_...` (cada comentario indica cómo generarlo con `openssl`) y deja `PLATFORM_TLS_MODE` vacío. `PLATFORM_ADMIN_URL=https://plataforma.<tu-dominio>`. **`ADMIN_ALLOWED_CIDRS`** es la lista blanca de IP o VPN (entre comillas, separadas por espacios): fuera de ella el proxy responde 403. **No incluyas rangos privados ni del bridge de Docker** (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`): el tráfico IPv6 o el que pasa por docker-proxy llega como `172.x.0.1` y saltaría la lista. El compose publica solo IPv4 (`0.0.0.0`). Si tu IP cambia, edita el fichero y ejecuta `docker compose -f docker-compose.platform.yml --env-file .env.platform up -d platform-proxy`. Guarda una copia de `.env.platform` fuera del VPS: sin `TEAM_TOTP_ENCRYPTION_KEY` los secretos TOTP no se pueden descifrar.

### 11.2b Clave de firma (obligatoria: sin ella la plataforma no arranca)

La plataforma firma el estado deseado con una clave Ed25519 (T-0012). Hay que generarla **antes** del primer despliegue, fuera del repositorio y del contexto de Docker:

```bash
sudo install -d -m 700 -o 1000 -g 1000 /etc/gestion-plataforma
cd /opt/gestion-plataforma/apps/platform-api
pnpm install --frozen-lockfile
pnpm signing:generate --kid p-2026-1 --out /etc/gestion-plataforma/platform-signing.pem
sudo chown 1000:1000 /etc/gestion-plataforma/platform-signing.pem   # uid del usuario `node` del contenedor; se queda en 0400
```

El comando crea el fichero con modo `0400` (y falla si ya existe), y muestra el `kid`, la clave **pública** y la entrada del llavero; nunca imprime la privada. Después:

1. Pega la entrada en `contracts/platform/keyring.json` (`"keys": [ ... ]`, estado `active`) y **commitea el llavero** (solo claves públicas).
2. En `.env.platform`: `PLATFORM_SIGNING_KID=p-2026-1` y `PLATFORM_SIGNING_KEY_HOST_FILE=/etc/gestion-plataforma/platform-signing.pem`.
3. Copia de seguridad de la privada **fuera del VPS** (gestor de contraseñas o soporte cifrado). Si se pierde, hay que rotar a la clave siguiente.

La API termina con error al arrancar si falta alguna variable, el fichero no es Ed25519, tiene permisos para grupo/otros, el `kid` no está en el llavero con estado `active` o la pública del llavero no coincide. El `kid` `test-only-1` de `contracts/platform/v1/test-keys/` es **solo de pruebas**: jamás va al llavero de producción.

**Rotación (clave siguiente).** Genera la siguiente **fuera de línea** (`--status next`, en otro equipo), guarda su privada fuera del VPS y publica solo su entrada `next` en `keyring.json` con antelación suficiente para que todas las instancias la tengan. Para usarla: copia la privada al VPS (misma ruta y permisos), cambia `PLATFORM_SIGNING_KID`, pon la nueva en `active` y la anterior en `revoked` (con `revokedAt`) en el llavero y reinicia `platform-api`. La propagación del llavero a las instancias por `release.json` es de T-0007: hasta entonces, una rotación exige que las instancias ya conozcan la clave.

**Si se compromete la clave (SEC-16).** Quien la tenga puede suspender o cambiar licencias de las dedicadas y retener actualizaciones. Pasos: (1) genera ya una clave nueva y publícala como `active` en el llavero; (2) marca la comprometida como `revoked` y publica el llavero actualizado; (3) cambia `PLATFORM_SIGNING_KID`, sustituye el fichero y reinicia; (4) revisa la auditoría y las alertas; (5) las instancias que no hayan recibido la revocación seguirán confiando en la antigua hasta T-0007: contáctalas. Al mudar la plataforma a otro VPS (D-028) hay que rotar la clave.

### 11.3 Primer despliegue y primer OWNER

```bash
docker compose -f docker-compose.platform.yml --env-file .env.platform up -d --build
docker compose -f docker-compose.platform.yml --env-file .env.platform ps       # todo healthy; platform-migrate termina (Exited 0)
curl -sI https://plataforma.<tu-dominio>/ | grep -i "content-security-policy"
docker compose -f docker-compose.platform.yml --env-file .env.platform run --rm platform-api \
  pnpm team:create-owner --email tu@correo.com --name "Tu nombre"
```

Guarda la contraseña temporal que imprime; en el primer acceso se cambia y se da de alta el TOTP. Para actualizar: `git pull` (o checkout del tag) y repetir el `up -d --build`: `platform-migrate` aplica las migraciones antes de arrancar la API.

**Orden al añadir una feature de plan** (p. ej. `voiceAi`): despliega la plataforma **antes** que cualquier instancia que la informe en `featuresInUse`; si no, la plataforma rechazaría el latido. Los planes no se tocan por migración: el OWNER añade la feature a `COMPLETO` (u otro plan) desde /planes si quiere activarla, lo que cambia la licencia firmada y sube `seq`.

### 11.4 Backup diario y copia de la auditoría fuera del host

Define `PLATFORM_BACKUP_REMOTE` (p. ej. `backup@otro-host:/srv/backups/plataforma/`, con clave SSH sin contraseña para el usuario `plataforma`) y programa con `crontab -e` como `plataforma`:

```cron
15 3 * * * cd /opt/gestion-plataforma && bash scripts/platform/backup-db.sh >>$HOME/plataforma-backup.log 2>&1 && bash scripts/platform/backup-audit.sh >>$HOME/plataforma-backup.log 2>&1
```

Los ficheros quedan en `BACKUP_DIR` (modo 700; `platform-postgres-*.sql.gz` y `platform-audit-*.jsonl.gz`, modo 600). **Van sin cifrar** salvo que definas `PLATFORM_BACKUP_AGE_RECIPIENT` (clave pública de `age`, con `age` instalado): entonces se guardan como `.age` y se descifran con `age -d -i clave.txt -o fichero fichero.age` antes de restaurar. Sin cifrado, la copia remota debe ir solo a un destino de confianza. La rotación local no está automatizada: borra los antiguos a mano o con `find`.

### 11.5 Restauración

```bash
# BD completa (borra y recrea la BD `platform`):
bash scripts/platform/restore-db.sh --backup backups/platform-postgres-XXXX.sql.gz
# Solo recuperar la auditoría (no borra nada; ignora ids ya existentes):
bash scripts/platform/restore-db.sh --audit backups/platform-audit-XXXX.jsonl.gz
```

Si la BD se perdió: restaura el último `--backup` y, en la misma orden, añade `--audit` con la exportación más reciente para recuperar los eventos posteriores al `pg_dump`. Si el volumen es nuevo, después ejecuta `docker compose -f docker-compose.platform.yml --env-file .env.platform run --rm platform-migrate` para volver a dar `LOGIN` a `platform_runtime`.

### 11.6 Cuentas bloqueadas y contraseñas temporales

- Una cuenta bloqueada por intentos fallidos la desbloquea **otro OWNER** (`POST /team/:id/reactivate`). Si solo hay un OWNER y se bloquea, espera a que acabe el bloqueo (máx. 1 h) o, con acceso al VPS, crea otro con `pnpm team:create-owner --force-additional`.
- Las contraseñas temporales caducan a las 72 h; si caduca, otro OWNER genera una nueva con `reset-2fa`.

### 11.7 Aislamiento con el taller (SEC-16)

El usuario `plataforma` está en el grupo `docker`, que equivale a root en el host: **no aísla** los secretos del taller ni de la plataforma mientras compartan VPS. Es una limitación aceptada de D-028; la solución es el VPS aparte antes de lanzar a clientes.

### 11.8 El puerto 443: taller y plataforma en VPS distintos

Desde T-0021 el proxy del taller publica el **80 y el 443** siempre (también con `TALLER_TLS_MODE=off`). Decisión (D-168, sustituye a la parte pendiente de D-050): **no hay proxy frontal común**; la plataforma se despliega en **otro VPS** (D-028, SEC-16). Si alguien lanza el compose de la plataforma en el VPS del taller, Docker falla con «port is already allocated» al publicar el 443 y la plataforma no arranca, sin afectar al taller. Si algún día tuvieran que compartir host, antes hay que montar un proxy frontal que enrute por nombre de host y ajustar los dos compose.

## 12. Despliegue por imagen (T-0007)

Alternativa al build en el servidor: el VPS descarga las imágenes firmadas de GHCR por digest, verifica la firma y arranca `docker-compose.instance.yml`. Cómo se publican: [`architecture/release-chain.md`](architecture/release-chain.md). El modo build (§4 y §6) sigue funcionando igual, sin ningún flag nuevo.

### 12.1 Requisitos y variables

En el VPS, además de Docker: `cosign` v3.1.6, `oras` 1.4.0, `openssl` y `node` 20 (mismas instrucciones que el sobremesa, en `release-chain.md`). Los pasos manuales de esa guía (clave pública, cuenta de máquina y token) tienen que estar hechos.

`deploy.sh --image-tag` lee del `.env.prod` y **aborta** si falta una:

| Variable | Valor |
|---|---|
| `TALLER_REGISTRY` | `ghcr.io/<owner>` (en minúsculas). Debe coincidir con el `registry` del `release.json` |
| `TALLER_REGISTRY_USER` | La cuenta de máquina de GHCR |
| `TALLER_REGISTRY_TOKEN_FILE` | Ruta del fichero con el PAT `read:packages`, modo `0600` o más estricto (o `--registry-token-file`) |
| `TALLER_COSIGN_PUB_FILE` | Ruta de `cosign.pub`, p. ej. `/etc/gestion-taller/cosign.pub` (o `--cosign-pub`). **Fuera del checkout** y no escribible por grupo ni otros: si no, `deploy.sh` aborta (solo `--allow-test-key`, en ensayo, admite la del repo) |
| `HTTP_PORT` | Puerto HTTP que publica el `proxy` (Caddy). `80` en el VPS. `HTTPS_PORT` (443 por defecto) es el HTTPS. El modo de TLS y sus variables son los de §3 y §10 |
| `COMPOSE_PROJECT_NAME` | **El mismo del despliegue por build** (`gestion-taller`): así se reutiliza el volumen `postgres_data` |

Más las de siempre (`POSTGRES_*`, `DATABASE_URL`, `JWT_SECRET`, `CORS_ALLOWED_ORIGINS`). Un valor que empiece por `cambiar` (sin distinguir mayúsculas) o que contenga `CAMBIAR_` (p. ej. `postgresql://u:CAMBIAR_x@h/db`) en el `.env.prod` también aborta el script. Los flags `--allow-test-key` y `--registry-plain-http` solo se leen de la línea de comandos: ninguna asignación del `.env.prod` los activa (las variables internas son `readonly` y una asignación a ellas aborta). Ojo: un comentario al final de una línea con `CAMBIAR_` también aborta (falla seguro); quítalo.

### 12.2 Comandos

```bash
# Desplegar una versión (descarga release.json, verifica firma y esquema, verifica cada imagen con cosign,
# baja por digest, migra y arranca; sin tocar nada si algo no verifica)
bash scripts/production/deploy.sh --env-file .env.prod --image-tag vX.Y.Z

# Backup y restauración con el compose de instancia: pasa el .env.images del último despliegue
bash scripts/production/backup-db.sh  --env-file .env.prod --images-env-file .env.images
bash scripts/production/restore-db.sh --env-file .env.prod --images-env-file .env.images --backup backups/pre-vX.Y.Z.sql.gz

# Solo verificar una release (login, oras pull, firma y esquema de release.json, cosign verify, docker pull):
# no toca compose, .env.images ni deployments.log
bash scripts/production/deploy.sh --env-file .env.prod --image-tag vX.Y.Z --verify-only

# Rollback a una versión anterior (no usa git; --ref y --image-tag son excluyentes).
# Con --restore-db, ANTES de restaurar la BD ejecuta `deploy.sh --verify-only` de esa versión: si no verifica, no se restaura nada
bash scripts/production/rollback.sh --env-file .env.prod --image-tag vX.Y.Z-anterior [--restore-db backups/pre-vX.Y.Z.sql.gz]
```

- **`.env.images`**, junto al `.env.prod` (o en `--images-env-file`): lo escribe `deploy.sh` con `TALLER_*_IMAGE=repo@sha256:…`. No se edita. `backup-db.sh` y `restore-db.sh` solo usan el compose de instancia si les pasas este fichero; sin él siguen en modo build.
- **`deployments.log`**, junto al `.env.prod`: una línea `start` con la versión y los tres digests al empezar y una `ok` al terminar. Un `start` sin su `ok` es un despliegue que falló a medias.
- El `proxy` (Caddy, el mismo que en build) publica `HTTP_PORT` y `HTTPS_PORT`; el `frontend` no publica nada. Su configuración va **en línea** en el compose (`configs:`, generada desde `docker/proxy/caddy/` con `node scripts/production/caddy-instance-configs.mjs`), así que la instancia sigue sin rutas del repo. Requiere **Docker Compose ≥ 2.23.1**; con una versión anterior `compose config` falla antes de tocar nada. Ni el proxy ni el nginx de la imagen sirven `/api/health` ni `/api/internal/` (404): la versión solo se ve por la red interna (D-080). Como en build, el certificado vive en `caddy_data` (no uses `down -v`).
- **Endurecimiento del compose de instancia**: `backend`, `frontend` y `migrate` corren con el sistema de ficheros de solo lectura (`read_only`, con `/tmp` en tmpfs; el backend no escribe en disco), `cap_drop: [ALL]` y `no-new-privileges`. El código y los estáticos de las imágenes son de root: el usuario de ejecución (`node`, `nginx`) no puede cambiarlos. `postgres` no lleva `read_only` (escribe en su datadir), ni el `proxy`: Compose no puede copiar los `configs` en línea a un contenedor de solo lectura; conserva `cap_drop: [ALL]` + `NET_BIND_SERVICE`, `no-new-privileges` y `/tmp` en tmpfs. Si añades un servicio o una función que escriba en disco, declara su volumen o tmpfs.
- Las imágenes viejas hacen falta para el rollback: no las borres del registro mientras quieras volver a ellas.

Comprobación tras desplegar:

```bash
DC="docker compose --env-file .env.prod --env-file .env.images -f docker-compose.instance.yml"
$DC ps                                                   # postgres, backend, frontend y proxy healthy; migrate terminado
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:${HTTP_PORT:-80}/        # 200
$DC exec -T backend node -e "require('http').get('http://127.0.0.1:3000/health',r=>r.pipe(process.stdout))"   # {"status":"ok","version":"vX.Y.Z"}
```

**Aviso (pendiente):** los scripts de alta de §5.1 (`pnpm tenant:create`, `tenant:features`) usan `tsx` y `prisma/scripts/`, que la imagen `taller-backend` (solo `dist/` y dependencias de producción) no incluye. Con el compose de instancia no se pueden ejecutar así; hasta resolverlo (lo hará el agente de la instancia, T-0008a, o una tarea aparte), haz las altas antes de pasar a imágenes o desde un checkout en build.

### 12.3 Pasar el VPS actual de build a imágenes

**Primero se ensaya en local**, sin GHCR, con un registro `registry:2`, la clave de pruebas y los flags de ensayo (`--allow-test-key --registry-plain-http`; el segundo exige el primero y solo vale para ensayos). Desde la raíz del repo, en un equipo con Docker, `cosign` y `oras`:

```bash
REG=localhost:5000/ensayo; VER=v0.4.0; W="$(mktemp -d)"
docker run -d --name registro-ensayo -p 127.0.0.1:5000:5000 registry:2

# 1. Construir (amd64) y subir
bash scripts/release/build-images.sh --version "$VER" --tag-prefix "$REG"
for n in backend frontend migrate; do docker push "$REG/taller-$n:$VER"; done
digest() { docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$REG/taller-$1:$VER" | grep -F "$REG/taller-$1@" | head -n1 | sed 's/^.*@//'; }

# 2. Firmar con la clave de pruebas (contraseña vacía) y sin Rekor
export COSIGN_PASSWORD=
KEY=contracts/platform/release/test-keys/cosign-test.key
for n in backend frontend migrate; do
  cosign sign --key "$KEY" --tlog-upload=false --use-signing-config=false --new-bundle-format=false \
    --allow-insecure-registry --yes "$REG/taller-$n@$(digest $n)"
done

# 3. release.json firmado y subido como artefacto OCI. El esquema exige ghcr.io en `registry`:
#    en el ensayo el manifiesto dice ghcr.io/ensayo y las imágenes se bajan de TALLER_REGISTRY.
printf '# Novedades y cambios\n\n## %s · 2026-12-01\n\n### Mejoras\n- 2026-12-01 · — · — · Ensayo.\n' "$VER" > "$W/CHANGELOG.md"
node scripts/release/make-release-json.mjs --version "$VER" --registry ghcr.io/ensayo \
  --backend-digest "$(digest backend)" --frontend-digest "$(digest frontend)" --migrate-digest "$(digest migrate)" \
  --changelog "$W/CHANGELOG.md" --output "$W/release.json"
cosign sign-blob --key "$KEY" --tlog-upload=false --use-signing-config=false --new-bundle-format=false \
  --output-signature "$W/release.json.sig" --yes "$W/release.json"
( cd "$W" && oras push --plain-http --artifact-type application/vnd.taller.release.v1 "$REG/taller-release:$VER" \
    release.json:application/vnd.taller.release.manifest.v1+json release.json.sig:text/plain )

# 4. Un .env de ensayo (ignorado por git) a partir de .env.instance.example, sin ningún CAMBIAR*,
#    con otro nombre de proyecto y un puerto libre
cp .env.instance.example .env.ensayo && chmod 600 .env.ensayo
#    edita: COMPOSE_PROJECT_NAME=ensayo-taller · HTTP_PORT=18080 · POSTGRES_PASSWORD, DATABASE_URL y JWT_SECRET (openssl rand -hex 24)
#           CORS_ALLOWED_ORIGINS=http://localhost:18080
#    añade: TALLER_REGISTRY=localhost:5000/ensayo · TALLER_COSIGN_PUB_FILE=$PWD/contracts/platform/release/test-keys/cosign-test.pub

# 5. Desplegar como se haría en el VPS
bash scripts/production/deploy.sh --env-file .env.ensayo --image-tag "$VER" --allow-test-key --registry-plain-http
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18080/        # 200

# 6. Limpiar
docker compose -p ensayo-taller --env-file .env.ensayo --env-file .env.images -f docker-compose.instance.yml down -v
docker rm -f registro-ensayo; rm -f .env.ensayo .env.images; rm -rf "$W"
```

Qué debe pasar: `deploy.sh` avisa de que usa la clave de pruebas, verifica `release.json` y las tres firmas, escribe `.env.images` y `deployments.log` y deja `backend` y `frontend` healthy. Sin `--allow-test-key` tiene que **negarse** (la clave de pruebas se rechaza por su huella).

**En el VPS**, con el ensayo hecho y la primera release publicada:

1. Haz los pasos manuales pendientes de `release-chain.md` (§8: acceso de la cuenta de máquina a los paquetes; token y `cosign.pub` en `/etc/gestion-taller/`). Instala `cosign`, `oras`, `openssl` y `node`.
2. `git fetch --tags --prune && git checkout vX.Y.Z` (los scripts y el compose de instancia salen del tag).
3. **Backup antes de tocar nada**, con el modo actual, y cópialo fuera del VPS: `bash scripts/production/backup-db.sh --env-file .env.prod --output backups/pre-imagenes-vX.Y.Z.sql.gz`.
4. Añade al `.env.prod` las variables de §12.1. `COMPOSE_PROJECT_NAME` tiene que ser el actual: `docker volume ls | grep postgres_data` debe mostrar `<proyecto>_postgres_data`, que es el volumen que reutiliza el compose de instancia (mismos nombres de servicio y de volumen, sin mover datos).
5. `bash scripts/production/deploy.sh --env-file .env.prod --image-tag vX.Y.Z`. Valida la configuración de Caddy, migra, levanta `backend` y `frontend` y recrea el `proxy` (el mismo servicio y el mismo volumen `caddy_data` que en build: no se vuelve a pedir el certificado). Hay un corte de segundos.
6. Valida (§12.2) y comprueba en el navegador. `docker-compose.prod.yml` deja de usarse; el `proxy` sigue, ahora definido en el compose de instancia.
7. **Actualiza el cron de backup** (§9) a `backup-db.sh --env-file .env.prod --images-env-file .env.images`: sin ese flag usaría el compose de build y recrearía el contenedor de Postgres con otra definición.

### 12.4 Volver al build

Si algo falla y quieres volver al despliegue por build:

```bash
git checkout vX.Y.Z-conbuild        # el último tag desplegado por build (v0.3.2 al escribir esto)
bash scripts/production/deploy.sh --env-file .env.prod     # sin --image-tag
```

Sin el flag, `deploy.sh` reconstruye las imágenes, recrea `backend` y `frontend` con `docker-compose.prod.yml` y recrea el `proxy` (Caddy, con los ficheros de `docker/proxy/caddy/`). La BD es la misma. Si la release por imagen aplicó migraciones que el tag viejo no entiende, restaura antes el backup de §12.3 con `restore-db.sh` **sin** `--images-env-file` (o usa `rollback.sh --ref … --restore-db …`).
