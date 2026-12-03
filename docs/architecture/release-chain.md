# Cadena de releases (T-0007)

Cómo se publica una versión instalable sin código fuente: tres imágenes firmadas en GHCR privado y un `release.json` firmado. Decisiones: D-079 a D-086 (`decisions/LOG.md`), diseño original en el [ADR 0004](../decisions/0004-plataforma-contrato-licencias-actualizaciones.md) §4. Riesgos: SEC-17 y SEC-19 en [`security.md`](security.md).

> **El workflow no funciona hasta que hagas los [pasos manuales](#pasos-manuales-del-usuario).** El mecanismo está construido y probado con un registro local; GitHub (runner, claves, permisos de paquetes) no se ha probado.

## Qué se publica

| Artefacto | Dónde | Para qué |
|---|---|---|
| `taller-backend`, `taller-frontend`, `taller-migrate` | `ghcr.io/<owner>/taller-<nombre>:vX.Y.Z` (privado), **solo `linux/amd64`** (D-086) | Lo que ejecuta la instancia. `taller-frontend` lleva nginx dentro (SPA y `/api` de respaldo); desde T-0021 el puerto de entrada lo publica el `proxy` Caddy del compose de instancia (imagen oficial fijada por digest, fuera de `release.json` como `postgres`) |
| Firma cosign de cada imagen | En el mismo registro, por **digest** | Comprobar que la imagen la publicó la cadena |
| `release.json` + `release.json.sig` | Assets de la GitHub Release **y** artefacto OCI `ghcr.io/<owner>/taller-release:vX.Y.Z` (D-084) | Versión, digests, `minFromVersion`, claves revocadas y notas. El VPS lo baja con el mismo token `read:packages` que las imágenes |

Las firmas van **sin Rekor** (`--tlog-upload=false`; al verificar, `--insecure-ignore-tlog`): un repo privado no publica sus digests en un log público (D-083). La verificación es solo por clave pública.

## Flujo

```text
dev ──(/release-check: APTO)──► merge a main ──► tag vX.Y.Z empujado
                                                       │
        gh workflow run release.yml --ref vX.Y.Z   (lanzarlo ES la aprobación, D-081)
                                                       ▼
   verify ──► gate ──► publish ──► cleanup (siempre)
                │        │
                │        └─ outputs: ID de cada imagen construida (docker build --iidfile)
   publish: daemon exclusivo → ID local == output del gate → push por ID → digests → cosign sign (por digest)
            → cosign verify → release.json → sign-blob → verify-release.sh → oras push
            → el tag sigue en el commit (API de GitHub) → gh release create (ÚLTIMO)
```

Todos los jobs corren en el runner self-hosted (`[self-hosted, taller-release]`) con `permissions` mínimos por job (`verify` añade `packages: read` para consultar el registro). Solo se usa `actions/checkout` (fijada por SHA); el resto son CLIs del runner. `concurrency` por tag, sin cancelar.

| Job | Qué comprueba | Por qué |
|---|---|---|
| `verify` | El ref es un tag `vX.Y.Z`; `github.actor` **y** `github.triggering_actor` son el propietario del repo; el tag sigue apuntando al commit lanzado y ese commit está en `origin/main`; el `CHANGELOG.md` tiene la sección de la versión; `release-meta.json` es válido (semver, `minFromVersion` ≤ versión) y genera un `release.json` de mentira que pasa el esquema; no existe ya una release con ese tag **ni** el artefacto OCI `taller-release:vX.Y.Z` en el registro (un tag publicado no se reutiliza; "not found" cuenta como no publicado y cualquier otro error falla) | Sustituyen al Environment y al ruleset de D-037, que un repo privado del plan gratuito no tiene. Se ejecuta **antes** de bajar código |
| `gate` | Daemon de Docker exclusivo del runner (`scripts/release/check-docker-isolation.sh`), `node scripts/docs/generate.mjs --check`, `node --test scripts/release/*.test.mjs` (ambos sin `node_modules`), build de las tres imágenes (con `--iidfile`; su ID sale como `output` del job), migración desde **N-2** y desde el **tag anterior** (sobre un Postgres desechable) y *smoke* de la instancia (`docker-compose.instance.yml` con secretos aleatorios) (D-082) | Una dedicada tiene que poder saltar desde cualquier versión soportada (N-2). `pnpm test` queda en `/release-check`: hoy hay 5 suites del backend rotas |
| `publish` | Daemon exclusivo (otra vez); las imágenes que sube son las del gate: el ID de `taller-x:TAG` en el daemon tiene que ser **igual al output del gate** (las etiquetas se pueden falsificar, los outputs no; además se comprueban `revision` y `version`) y se sube la imagen **por ID**; firma cada digest con cosign y **verifica** con `cosign.pub` del repo; firma `release.json` y lo verifica con `verify-release.sh` **sin** `--allow-test-key`; sube el artefacto OCI (con la anotación `source`, que lo vincula al repo) y, como último paso, comprueba en la API de GitHub que el tag sigue en el commit lanzado y crea la GitHub Release | No se vuelve a construir: se firma exactamente lo que se probó. Si algo falla antes del último paso, no queda release |
| `cleanup` | Borra del daemon solo las imágenes de ese tag (sin `prune`) | El daemon es del usuario |

`BUILD_DATE` de las imágenes sale de la fecha del commit (o de `SOURCE_DATE_EPOCH`), no del momento del build. Los Dockerfiles copian el código y los estáticos como root (sin `--chown`), de modo que el usuario de ejecución (`node`, `nginx`) no puede modificarlos.

El `GITHUB_TOKEN` solo escribe paquetes y releases en `publish` (`packages: write`, `contents: write`). Las credenciales de Docker se aíslan en un `DOCKER_CONFIG` temporal que se borra al terminar.

## `release.json` y `release-meta.json`

- **`release.json`** (esquema: [`contracts/platform/release/release.schema.json`](../../contracts/platform/release/README.md)): `schemaVersion`, `version`, `date`, `registry`, `images.{backend,frontend,migrate}` (`repository` + `digest`), `contractVersion`, `minFromVersion`, `revokedKeys` (las claves de la plataforma con estado `revoked` en `contracts/platform/keyring.json`) y `notes` (`novedades`, `mejoras`, `correcciones`, `seguridad`, tal cual del CHANGELOG y **sin** Interno). Lo genera `scripts/release/make-release-json.mjs` en forma canónica; la firma va sobre sus bytes exactos (ECDSA P-256 / SHA-256, base64), así que se verifica con `openssl` (`scripts/release/verify-release.sh`) sin depender de cosign.
- **`scripts/release/release-meta.json`**: `contractVersion` (versión del contrato plataforma-instancia, hoy 1) y `minFromVersion` (la versión más antigua desde la que se puede actualizar directamente a esta serie). **Se actualiza a mano, en la tarea que cambia el contrato o la compatibilidad**: sube `minFromVersion` cuando se retire una migración o un paso intermedio obligatorio, y nunca por encima de la versión que se publica (el workflow falla si lo es). Un cambio en el CHANGELOG no lo toca.
- Notas: la sección `## vX.Y.Z · fecha` del CHANGELOG, que `/release-check` prepara en `dev` antes del tag.

Herramientas y sus opciones: [`scripts/release/README.md`](../../scripts/release/README.md).

## Pasos manuales del usuario

Hazlos en este orden. Marca SEC-17 y SEC-19 como cerrados en `security.md` solo cuando estén todos.

### 1. Preparar el sobremesa

Un **usuario del sistema dedicado** (sin tu sesión, sin tus claves SSH ni tu `~/.docker`) y un **daemon de Docker exclusivo de ese usuario**. Linux (o macOS) con estas herramientas, con la versión indicada:

| Herramienta | Versión |
|---|---|
| Docker (con `buildx` y `compose`) | Engine reciente |
| git, openssl, curl | las del sistema |
| Node | 20 |
| pnpm | 10.34.5 |
| gh (GitHub CLI) | reciente (la versión no está fijada: usa la estable) |
| cosign | v3.1.6 |
| oras | 1.4.0 |

**El daemon de Docker tiene que ser exclusivo del usuario del runner.** Con un daemon de sistema (Linux o WSL2), cualquier cuenta del grupo `docker` (tu cuenta de desarrollo, por ejemplo) equivale a root: con `docker run -v` lee la clave y la contraseña de cosign de `ghrunner`, y puede sustituir imágenes entre `gate` y `publish`. Por eso **`ghrunner` no va en el grupo `docker` de sistema** y usa una de estas opciones:

1. **Docker rootless de `ghrunner`** (recomendada): un daemon que corre como `ghrunner`, con su propio socket (`/run/user/<uid>/docker.sock`). **Rootless no basta si sigue el daemon de sistema:** cualquier cuenta del grupo `docker` sigue siendo root en el equipo y leería `/home/ghrunner/taller-release-keys` con `docker run -v`. Por eso el daemon de sistema se **desactiva** y el grupo `docker` queda **sin miembros** (tu cuenta de desarrollo usa su propio Docker rootless). Tampoco puede haber cuentas con `sudo` sin contraseña (NOPASSWD). El workflow comprueba que `docker info` incluye `rootless` en `SecurityOptions` y que el grupo `docker` no tiene miembros, ni secundarios ni de grupo primario.
2. **Una VM dedicada** (o un daemon dedicado) para el runner. El workflow no puede comprobarlo: lo declaras tú con `TALLER_RUNNER_DOCKER_ISOLATED=1` en el `.env` del runner (junto a las rutas de la clave). Es tu declaración explícita de que ninguna otra cuenta alcanza ese daemon.
3. **macOS**: el Docker Desktop de la sesión del usuario del runner (y nadie más con acceso a esa sesión). El workflow solo avisa en Darwin, no aborta.

Sin una de ellas, `gate` y `publish` abortan en su primer paso.

**Linux (Ubuntu/Debian, usuario `ghrunner`):**

```bash
sudo adduser --disabled-password --gecos "" ghrunner
# SIN `usermod -aG docker`. Docker rootless para ghrunner (requiere uidmap y dbus-user-session):
sudo apt-get install -y uidmap dbus-user-session docker-ce-rootless-extras
# El paquete docker-ce deja activo el daemon de sistema: se desactiva y el grupo docker se vacía.
sudo systemctl disable --now docker.service docker.socket
getent group docker                               # el cuarto campo debe quedar vacío
sudo gpasswd -d <tu-cuenta-de-desarrollo> docker  # por cada miembro; esa cuenta usa su propio rootless
sudo grep -rn NOPASSWD /etc/sudoers /etc/sudoers.d/ || echo "sin NOPASSWD"
sudo loginctl enable-linger ghrunner               # el daemon sigue vivo sin sesión abierta
sudo -iu ghrunner dockerd-rootless-setuptool.sh install
# En el .env del runner (paso 3) y en el shell de ghrunner: DOCKER_HOST=unix:///run/user/<uid de ghrunner>/docker.sock

# cosign y oras: binarios fijados, con comprobación de la suma (mira los .sha256 / checksums de cada release)
cd "$(mktemp -d)"
curl -fsSLO https://github.com/sigstore/cosign/releases/download/v3.1.6/cosign-linux-amd64
curl -fsSLO https://github.com/sigstore/cosign/releases/download/v3.1.6/cosign_checksums.txt
grep ' cosign-linux-amd64$' cosign_checksums.txt | sha256sum -c -
sudo install -m 0755 cosign-linux-amd64 /usr/local/bin/cosign

curl -fsSLO https://github.com/oras-project/oras/releases/download/v1.4.0/oras_1.4.0_linux_amd64.tar.gz
curl -fsSLO https://github.com/oras-project/oras/releases/download/v1.4.0/oras_1.4.0_checksums.txt
grep ' oras_1.4.0_linux_amd64.tar.gz$' oras_1.4.0_checksums.txt | sha256sum -c -
sudo tar -xzf oras_1.4.0_linux_amd64.tar.gz -C /usr/local/bin oras

# Node 20 (NodeSource o nvm) y pnpm fijado
corepack enable && corepack prepare pnpm@10.34.5 --activate    # o: npm i -g pnpm@10.34.5
# gh: https://github.com/cli/cli/blob/trunk/docs/install_linux.md
cosign version && oras version && node -v && pnpm -v && gh --version && docker buildx version
```

**macOS:** mismo esquema con los binarios `cosign-darwin-arm64` (o `-amd64`) y `oras_1.4.0_darwin_arm64.tar.gz`, comprobando la suma con `shasum -a 256 -c`. Crea un usuario estándar aparte (Ajustes del Sistema → Usuarios) y usa Docker Desktop **de ese usuario**. `brew install cosign oras` instala la última versión, no la fijada: úsalo solo si coincide con las de arriba.

**Windows:** el runner va en **WSL2** (Ubuntu) con Docker rootless dentro de WSL2 (no Docker Desktop con integración WSL, que comparte daemon con tu cuenta), y se siguen los pasos de Linux. Las rutas de claves están dentro de WSL2. **Ojo:** la cuenta de Windows dueña de la distro entra como root con `wsl -d <distro> -u root` sin contraseña, así que cualquier programa de esa cuenta leería la clave. La distro del runner tiene que ser de **una cuenta de Windows aparte**, que no uses a diario. Si no, usa una VM Hyper-V dedicada (opción 2).

**Directorio del runner y herramientas, de root.** Un proceso de `ghrunner` (un paso de workflow comprometido, por ejemplo) no debe poder cambiar el propio runner ni los binarios que firman: instala `cosign`, `oras`, `gh`, `node` y `docker` en `/usr/local/bin` (de root, como arriba) y deja el directorio del runner (`~/actions-runner`, salvo `_work`) propiedad de root, con `ghrunner` solo lectura:

```bash
# tras ./config.sh y antes de arrancar el servicio
sudo chown -R root:root /home/ghrunner/actions-runner
sudo chown ghrunner:ghrunner /home/ghrunner/actions-runner/_work        # el único directorio escribible
```

(`.env`, `.credentials*` y `.runner` los lee el servicio, no necesitan escritura.) Las claves del paso 3 van en un directorio aparte de `ghrunner`, no dentro del del runner.

Imágenes solo `linux/amd64`: en un sobremesa ARM, `buildx` las emula con QEMU y el gate tarda bastante más.

### 2. Registrar el runner solo en este repo

En GitHub: repo → Settings → Actions → Runners → **New self-hosted runner** (nivel repositorio, **nunca** de organización ni de usuario compartido). Copia el token (caduca en una hora). Como `ghrunner`:

```bash
mkdir -p ~/actions-runner && cd ~/actions-runner
# descarga y descomprime el paquete que indica GitHub en esa pantalla (comprueba su suma)
./config.sh --url https://github.com/<owner>/<repo> --token <TOKEN> --labels taller-release --name taller-release-1
sudo ./svc.sh install ghrunner      # como servicio
sudo ./svc.sh start
```

Tiene que haber **un solo runner** con la etiqueta `taller-release`: el gate construye las imágenes y `publish` las sube desde el mismo daemon de Docker (que es exclusivo de `ghrunner`, paso 1).

### 3. Generar la clave cosign (fuera del workspace)

El workspace del runner es `~/actions-runner/_work/`; la clave va **fuera** de él (el workflow lo comprueba).

```bash
# como ghrunner
install -d -m 700 ~/taller-release-keys && cd ~/taller-release-keys
umask 077
openssl rand -base64 36 > cosign.password      # contraseña fuerte
chmod 0400 cosign.password
COSIGN_PASSWORD="$(cat cosign.password)" cosign generate-key-pair      # crea cosign.key (cifrada) y cosign.pub
chmod 0400 cosign.key
```

Dile al runner dónde están. En `~/actions-runner/.env` (el servicio lo lee al arrancar; no son secretos, son rutas):

```bash
TALLER_COSIGN_KEY_FILE=/home/ghrunner/taller-release-keys/cosign.key
TALLER_COSIGN_PASSWORD_FILE=/home/ghrunner/taller-release-keys/cosign.password
# Con Docker rootless (Linux): el socket del daemon de ghrunner. Es obligatorio, porque publish usa un DOCKER_CONFIG
# temporal sin contextos; sin esto, docker iría al socket de sistema. publish comprueba que el daemon es el del gate.
DOCKER_HOST=unix:///run/user/<uid de ghrunner>/docker.sock
# Solo si en vez de Docker rootless usas una VM o un daemon dedicado (paso 1): declaración explícita de que
# ninguna otra cuenta llega a ese daemon. Sin Docker rootless y sin esta línea, el workflow aborta.
# TALLER_RUNNER_DOCKER_ISOLATED=1
```

Reinicia el servicio (`sudo ./svc.sh stop && sudo ./svc.sh start`). El workflow se niega a firmar si faltan, si apuntan dentro del workspace o si el fichero de la contraseña no es `0400`/`0600`.

### 4. Copia de seguridad offline de la clave

Sin `cosign.key` y su contraseña no puedes publicar más versiones con la misma clave (habría que rotar). Copia `cosign.key` y `cosign.password` a un soporte cifrado **sin conexión** (USB cifrado, gestor de contraseñas), cada uno por separado, y guárdalo fuera del sobremesa. Nunca en GitHub, el repo ni el VPS.

### 5. Subir `cosign.pub` al repo y al VPS

```bash
# en tu equipo de desarrollo, con cosign.pub copiado desde el sobremesa
git checkout dev && git checkout -b chore/cosign-pub
cp /ruta/a/cosign.pub contracts/platform/release/cosign.pub
git add contracts/platform/release/cosign.pub && git commit -m "chore(release): clave pública de cosign"
# merge a dev y, con la release, a main (git-workflow.md)
```

El workflow verifica con `contracts/platform/release/cosign.pub` **del tag**, así que tiene que estar en `main` antes del primer tag. En el VPS, **no la cojas del checkout**: cópiala por un canal aparte y compara la huella con la del sobremesa:

```bash
# sobremesa y VPS: la huella debe coincidir
openssl pkey -pubin -in cosign.pub -outform DER | openssl dgst -sha256
# VPS
sudo install -d -m 755 /etc/gestion-taller
sudo install -m 644 cosign.pub /etc/gestion-taller/cosign.pub     # TALLER_COSIGN_PUB_FILE
```

`deploy.sh --image-tag` **aborta** si la clave pública está dentro del checkout (un `git pull` la cambiaría: la raíz de confianza no puede viajar con el código que se verifica) o si es escribible por grupo u otros. Solo `--allow-test-key` (ensayo) admite la del repo.

### 6. Ajustes de Actions del repo

Repo → Settings → Actions → General:

- **Actions permissions**: *Allow select actions and reusable workflows*; desmarca "Allow actions created by GitHub" y "Marketplace verified creators", y en la lista permite **solo** `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (el SHA que usa el workflow).
- **Workflow permissions**: *Read repository contents and packages permissions* (solo lectura por defecto; `publish` pide lo que necesita) y **desmarca** "Allow GitHub Actions to create and approve pull requests".
- **Fork pull request workflows**: desactiva "Run workflows from fork pull requests" (el repo es privado y sin colaboradores, pero que quede cerrado).

### 7. Cuenta y acceso

- **2FA** obligatoria en tu cuenta (mejor con llave de seguridad o passkey).
- **Solo tu usuario tiene escritura** en el repo (Settings → Collaborators vacío). Es la mitigación principal del riesgo residual.
- **Deploy key de solo lectura en el VPS** (el VPS sigue necesitando los scripts y el compose por git):

  ```bash
  # en el VPS, como deploy
  ssh-keygen -t ed25519 -f ~/.ssh/gestion_taller_deploy -N ""
  cat ~/.ssh/gestion_taller_deploy.pub    # pégala en repo → Settings → Deploy keys, SIN "Allow write access"
  ```

### 8. GHCR: cuenta de máquina y paquetes

1. Crea una **cuenta de GitHub aparte** (la cuenta de máquina) con 2FA. En ella, **PAT clásico** con solo el scope `read:packages` (Settings → Developer settings → Tokens (classic)).
2. **Después de la primera release** (hasta entonces los paquetes no existen): en cada paquete `taller-backend`, `taller-frontend`, `taller-migrate` y `taller-release` (tu perfil → Packages → paquete → Package settings → Manage access) invita a la cuenta de máquina con rol **Read**.
3. En el mismo ajuste, comprueba que cada paquete está **vinculado al repo** y que el repo tiene rol **Write** en "Manage Actions access": sin eso, `GITHUB_TOKEN` no puede escribir. Las imágenes se vinculan solas por la etiqueta `org.opencontainers.image.source`, y el artefacto `taller-release` por la anotación del mismo nombre que le pone `oras push` (no probado contra GHCR real): si en la primera release falla el `oras push` con `denied`, vincula el paquete a mano y relanza (ver [Reintentar](#reintentar-tras-un-fallo-a-mitad)). `verify` consulta `taller-release:vX.Y.Z` con `GITHUB_TOKEN` (`packages: read`): si GHCR respondiera `denied` en vez de "not found" para un paquete que aún no existe, la primera release se para en `verify`; vincula/crea el paquete como arriba y relanza.
4. En el VPS, el token en un fichero `0600` (no en el `.env`):

   ```bash
   sudo install -d -m 755 /etc/gestion-taller
   sudo install -m 600 -o deploy -g deploy /dev/null /etc/gestion-taller/ghcr-token
   sudoedit /etc/gestion-taller/ghcr-token      # el PAT, una línea, sin salto de más
   ```

   `deploy.sh` aborta si el fichero es legible por grupo u otros.

### 9. Cuota de Packages: revísala

GHCR privado cuenta contra la cuota del plan (almacenamiento y transferencia mensual). **No se ha comprobado** la del plan gratuito: mira Settings → Billing and plans → Usage (hoy, en el plan Free, rondan los 500 MB de almacenamiento y 1 GB/mes de transferencia; confírmalo). Una imagen de backend con `node_modules` puede pesar cientos de MB, así que unas pocas versiones pueden agotarla. Si se agota, el `docker push` falla en `publish` (no queda release).

Borrar versiones viejas (nunca la desplegada ni la de vuelta atrás; `rollback.sh --image-tag` necesita sus imágenes):

```bash
gh auth refresh -s read:packages,delete:packages
gh api "/user/packages/container/taller-backend/versions" --jq '.[] | [.id, (.metadata.container.tags|join(","))] | @tsv'
gh api -X DELETE "/user/packages/container/taller-backend/versions/<id>"    # repite con frontend, migrate y release
```

(O desde la web: paquete → Package settings → versión → Delete.) Los dos manifiestos (`taller-release`) pesan unos KB: bórralos solo si retiras la versión.

### 10. Opcional: YubiKey con toque

Para que firmar exija una acción física, la clave cosign puede vivir en una YubiKey (PIV, política de toque obligatorio: `cosign piv-tool`). **El workflow actual firma con `--key <fichero>`**: usar la YubiKey exige cambiar `release.yml` y dejar la llave conectada al sobremesa. Queda como mejora si el riesgo residual lo pide.

## Lanzar una release

1. En `dev`: `/release-check vX.Y.Z` (tests unitarios, lint y security; los pasos de la CI no los repite).
2. Con el APTO: CHANGELOG (`Sin publicar` → `## vX.Y.Z · fecha`) commiteado en `dev`, merge a `main` y tag, como indica `/release-check`. **Empuja la rama y el tag.**
3. Desde cualquier equipo con `gh` autenticado como propietario:

   ```bash
   gh workflow run release.yml --ref vX.Y.Z
   gh run list --workflow release.yml --limit 1
   gh run watch          # o mira el run en la web
   ```

4. Al terminar existen la GitHub Release `vX.Y.Z` con `release.json` y `release.json.sig`, las tres imágenes firmadas y `taller-release:vX.Y.Z`. Despliegue: [`deployment-vps.md`](../deployment-vps.md) §12.

## Reintentar tras un fallo a mitad

Si falla antes del último paso de `publish`, **no hay GitHub Release**. Arregla la causa (cuota, permiso del paquete, runner caído…). Si el fallo fue **después** de `oras push`, el artefacto `taller-release:vX.Y.Z` ya existe y `verify` se negará a relanzar con ese tag (un tag publicado no se reutiliza): **borra a mano esa versión del paquete `taller-release`** (GitHub → tu perfil → Packages → `taller-release` → Package settings, o §9 con `gh api -X DELETE`) y relanza con el **mismo comando y el mismo tag**: las imágenes se vuelven a subir y a firmar por tag y manda el digest del `release.json` que se publica.

- El tag ya no apunta al commit lanzado, o hace falta corregir código: **no muevas el tag**. Publica un tag nuevo (`vX.Y.Z+1`).
- Si falló `gh release create` y la release quedó a medias: `gh release delete vX.Y.Z` (sin `--cleanup-tag`) y relanza. `verify` rechaza un tag que ya tiene release.
- `oras push` con `denied` en la primera release: vincula el paquete `taller-release` al repo (Package settings) y relanza.

## Retirar una versión mala (hoy)

No existe el catálogo con "retirar" (T-0015). Hasta entonces:

1. **Quita lo que el VPS descarga**: `deploy.sh --image-tag` baja `taller-release:vX.Y.Z`, no la GitHub Release. Borra esa versión del paquete `taller-release` (ver §9) y también la GitHub Release (`gh release delete vX.Y.Z`; el tag se queda, y no se reutiliza).
2. **No la despliegues**. Si ya está desplegada: `rollback.sh --image-tag vX.Y.(Z-1)` (con `--restore-db` si migró algo incompatible).
3. Publica la corrección como un tag nuevo.

## Si la clave cosign se compromete

Quien la tenga (y su contraseña) puede firmar imágenes y manifiestos que el VPS aceptaría.

1. Para el runner (`sudo ./svc.sh stop`) y revoca tokens: PAT de la cuenta de máquina, sesiones de `gh` en el sobremesa.
2. Genera una pareja nueva (paso 3, con otro nombre de fichero), actualiza las rutas del `.env` del runner y guarda la copia offline (paso 4).
3. Sustituye `contracts/platform/release/cosign.pub` en el repo (dev → main) y en el VPS (`/etc/gestion-taller/cosign.pub`, comparando la huella). Desde ese momento el VPS rechaza lo firmado con la clave vieja.
4. **Revisa qué se publicó** desde el posible compromiso: compara los digests de `deployments.log` del VPS con los de las GitHub Releases. Las versiones sospechosas se borran del registro y se publican de nuevo con un tag nuevo.
5. **Re-firma** las versiones legítimas que quieras conservar: `cosign sign --key <nueva> … <repo>@<digest>` por cada imagen y `cosign sign-blob` del `release.json`, con los mismos flags que `publish`; sube de nuevo `taller-release:vX.Y.Z` con `oras push` y `gh release upload --clobber`. Más simple: despliega solo versiones nuevas.
6. Las instancias dedicadas conocerán la clave pública a través del updater (T-0009): cómo se reparte una rotación a ellas queda por definir allí.

## Riesgo residual del runner self-hosted

**Cualquier persona con escritura en el repo puede ejecutar código en el sobremesa y firmar con la clave.** Basta una rama con un `release.yml` modificado lanzada con `workflow_dispatch`: el job corre en el runner con acceso a `cosign.key`, a su contraseña y al daemon de Docker. Las comprobaciones de `verify` están dentro del propio workflow, así que una rama que las quite las salta. Esto sustituye al Environment con aprobación y al ruleset de D-037 y queda en SEC-19.

Mitigaciones (por orden de peso):

- **Solo tú tienes escritura**, con 2FA y sin colaboradores; el token de `gh` de tu equipo es el activo a proteger.
- El runner es de **este repo** y tiene una etiqueta propia (ningún otro repo puede usarlo); workflows de forks desactivados; solo `actions/checkout`, fijada por SHA; sin `pull_request_target` ni disparadores automáticos.
- **Daemon de Docker exclusivo de `ghrunner`** (rootless, VM dedicada o Docker Desktop de su sesión, paso 1). Con un daemon de sistema compartido, cualquier cuenta del grupo `docker` leería la clave con `docker run -v` y podría cambiar imágenes entre `gate` y `publish`. El workflow aborta en `gate` y `publish` si el daemon no es rootless o si el grupo `docker` de sistema tiene miembros, salvo que declares una VM dedicada con `TALLER_RUNNER_DOCKER_ISOLATED=1`. Además, `publish` comprueba que habla con el mismo daemon que el gate (compara el ID de `docker info`; `DOCKER_HOST` va fijado en el `.env` del runner) y verifica las imágenes por ID contra un output del gate (no por etiquetas), y las sube por ID. **Lo que el workflow no puede comprobar** y queda en tus manos: que no haya `sudo` NOPASSWD, que el daemon de sistema siga desactivado, que en WSL2 la distro sea de otra cuenta de Windows y que en macOS nadie más use la sesión de `ghrunner`. Cualquier administrador del equipo puede leer la clave.
- **El gate no ejecuta código de dependencias en el host**: ni `pnpm install` ni los builds; todo eso corre dentro de `docker build`. En el host solo se ejecutan `generate.mjs --check` y los tests de `scripts/release/` (Node sin `node_modules`).
- **Directorio del runner y herramientas de root** (paso 1), salvo `_work`: un proceso de `ghrunner` no puede modificar el runner ni `cosign`, `oras`, `gh`, `node` o `docker`.
- Usuario del SO dedicado; la clave y la contraseña `0400`, fuera del workspace y de cualquier backup en la nube del sobremesa.
- **Apaga el servicio del runner entre releases** (`sudo ./svc.sh stop`) y arráncalo solo para publicar: un job no puede ejecutarse si el runner está parado.
- **Revisa `gh run list` tras cada publicación**; cualquier run que no lanzaste es una alerta.
- Opcional: YubiKey con toque (paso 10), que convierte la firma en una acción física.

Limitaciones que debes conocer (todas aceptadas, por diseño de un repo privado gratuito):

- **Solo `release.yml` puede usar el runner.** Cualquier `runs-on: self-hosted` futuro (en otro workflow del repo) caería en él y tendría acceso a la clave y al daemon: no añadas workflows con ese `runs-on`.
- **Sin Rekor no hay sello de tiempo** (D-083): si la clave se roba, no se puede probar qué firmas son anteriores al robo; la defensa es `deployments.log` del VPS y las GitHub Releases (sección anterior).
- **Versiones de las herramientas del runner**, fijadas aquí (si cambias una, cámbiala aquí y vuelve a probar el workflow): cosign v3.1.6, oras 1.4.0, Node 20, pnpm 10.34.5 (la imagen de build usa la misma), Docker Engine reciente con buildx y compose, `actions/checkout` v4.4.0 por SHA. `gh` y `openssl` son los de la distribución.
- **`deploy.sh` ejecuta el verificador desde el checkout del VPS** (`scripts/release/verify-release.sh` y `validate-release.mjs`): quien pueda escribir en ese checkout controla la verificación. El checkout debe ser de solo lectura para todo salvo `git pull` del usuario de despliegue, y la clave pública va fuera de él (`deploy.sh` lo exige).
- **`deploy.sh` no aplica `minFromVersion` ni `revokedKeys`** del `release.json`: se firman y se publican, pero nadie los hace cumplir hoy (T-0009 en el updater, T-0015 en el catálogo).
- Las imágenes son solo `linux/amd64`.

## Ficheros

`.github/workflows/release.yml` · `scripts/release/` · `contracts/platform/release/` (esquema, ejemplo, clave de pruebas y, cuando la pongas, `cosign.pub`) · `docker/images/` (Dockerfiles, `nginx.conf` y `env-check.sh`) · `docker-compose.instance.yml` y `.env.instance.example` (el bloque `configs` del proxy se genera desde `docker/proxy/caddy/` con `scripts/production/caddy-instance-configs.mjs`; el gate lo comprueba con `--check`) · `scripts/production/{deploy,rollback,backup-db,restore-db}.sh` · `scripts/release/check-docker-isolation.sh` (daemon exclusivo).
