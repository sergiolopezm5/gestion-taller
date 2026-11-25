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
