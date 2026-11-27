# Despliegue en VPS ARSYS con Docker

## Objetivo

Publicar `Gestion Taller` en un VPS limpio usando Docker, con acceso por `http://IP_PUBLICA/`, frontend servido por proxy en `:80`, API detrás de `/api` y PostgreSQL sin exposición pública.

## Artefactos incluidos

- `docker-compose.prod.yml`: topología de producción.
- `.env.prod.example`: plantilla de variables para el VPS.
- `docker/proxy/nginx.prod.conf`: reverse proxy público.
- `scripts/production/deploy.sh`: build + migraciones + arranque.
- `scripts/production/backup-db.sh`: backup PostgreSQL.
- `scripts/production/restore-db.sh`: restauración PostgreSQL.
- `scripts/production/rollback.sh`: rollback a un tag/commit anterior.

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
sudo ufw enable
sudo ufw status
```

Mantener cerrados `3000/tcp` y `5432/tcp`.

## 2. Preparar el repositorio

```bash
sudo mkdir -p /opt/gestion-taller
sudo chown deploy:deploy /opt/gestion-taller
cd /opt/gestion-taller
git clone <REPO_URL> .
cp .env.prod.example .env.prod
```

Si el repositorio es privado, configurar una deploy key de solo lectura antes del `git clone`.

## 3. Configurar variables de producción

Editar `.env.prod` y sustituir todos los placeholders. Valores mínimos:

```dotenv
COMPOSE_PROJECT_NAME=gestion-taller
POSTGRES_DB=gestion_taller
POSTGRES_USER=gestion_taller
POSTGRES_PASSWORD=<PASSWORD_FUERTE>
DATABASE_URL=postgresql://gestion_taller:<PASSWORD_FUERTE>@postgres:5432/gestion_taller?schema=public
JWT_SECRET=<SECRETO_LARGO_Y_ALEATORIO>
JWT_EXPIRES_IN=1d
CORS_ALLOWED_ORIGINS=http://IP_PUBLICA
VITE_API_BASE_URL=/api
BACKUP_DIR=backups
# Opcional: búsqueda automática de matrícula. Sin estas dos variables queda desactivada
# aunque el taller la tenga activada (`pnpm tenant:features`).
PLATE_LOOKUP_PROVIDER=rapidapi
PLATE_LOOKUP_API_KEY=<CLAVE_RAPIDAPI>
```

Las claves de proveedores externos solo van en `.env.prod` (no versionado), nunca en los `docker-compose*.yml`.

`CORS_ALLOWED_ORIGINS` debe incluir el origen público exacto, con protocolo. Mientras no exista dominio, usar `http://IP_PUBLICA`.

## 4. Primer despliegue

Desde `/opt/gestion-taller`:

```bash
bash scripts/production/deploy.sh --env-file .env.prod
```

El script realiza:

1. validación del `docker-compose.prod.yml`
2. pull de imágenes base
3. build de backend y frontend
4. arranque de PostgreSQL
5. ejecución explícita de `prisma migrate deploy`
6. arranque de backend, frontend y proxy

## 5. Validación inicial

Verificar salud de la API:

```bash
curl http://IP_PUBLICA/api/health
```

Debe responder:

```json
{"status":"ok"}
```

Verificar también:

- `http://IP_PUBLICA/` carga el frontend.
- `http://IP_PUBLICA/api/health` responde desde el proxy.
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
```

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
curl http://IP_PUBLICA/api/health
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

## 10. Cambio futuro a dominio

Cuando exista dominio:

1. actualizar DNS al VPS
2. cambiar `CORS_ALLOWED_ORIGINS` al origen final
3. sustituir el proxy HTTP por una variante con TLS
4. redeploy con `bash scripts/production/deploy.sh --env-file .env.prod`

La aplicación ya queda preparada para mantener la API detrás de `/api` sin reconstruir el frontend por cambios de host.

## 11. Plataforma del proveedor

La plataforma (`apps/platform-*`) se despliega con su propio compose (`docker-compose.platform.yml`, proyecto `gestion-plataforma`), sin tocar los pasos anteriores del taller. Diseño y variables: [`docs/architecture/platform.md`](architecture/platform.md).

### 11.1 Requisitos

- **DNS:** un subdominio propio (p. ej. `plataforma.<tu-dominio>`) con un registro A hacia la IP del VPS.
- **DNS del host público de las instancias (`/v1`)**: un segundo subdominio (p. ej. `instancias.<tu-dominio>`) con su propio registro A hacia la misma IP. Lo crea el usuario; sin él, Caddy no puede obtener su certificado y las instancias no pueden registrarse. Va en `PLATFORM_PUBLIC_URL` y **no lleva lista blanca de IP** (las instalaciones de los clientes llegan desde cualquier sitio).
- **Puerto 443 libre.** El 80 es del taller (nginx), así que Caddy no lo publica: obtiene el certificado por TLS-ALPN-01 en el 443. Abre el 443 en el firewall (`sudo ufw allow 443/tcp`).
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

### 11.8 Aviso: TLS del taller y el puerto 443

La plataforma usa **dos sitios en el mismo 443** (panel e instancias, `PLATFORM_ADMIN_URL` y `PLATFORM_PUBLIC_URL`), distinguidos por nombre de host. Hoy el taller va por HTTP en el 80 y la plataforma por el 443, así que no chocan. Cuando el taller pase a TLS (sección 10) los dos necesitarán el 443: habrá que poner **un proxy frontal común** (D-050) que enrute por nombre de host, o mudar la plataforma a otro VPS (D-028). Hazlo antes de activar TLS en el taller.
