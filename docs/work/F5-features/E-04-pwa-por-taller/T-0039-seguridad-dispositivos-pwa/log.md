# T-0039 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración (el guion de la prueba va aparte, al final).

## 2026-12-06 · iteración 1 · opus/high (plan)

**Resultado:** revisión y correcciones hechas; **pendiente la prueba en dispositivos** del usuario (guion abajo). `security` APTO CON CAMBIOS → corregido → **APTO** en la re-revisión. `qa` LISTO.

**Cambios**
- `docs/deployment-vps.md` — §10.9: interruptor del SW sin `clients.claim()` (bucle de recargas) y `Clear-Site-Data` solo en `/reset`. §3: rotación de VAPID y salida sin proxy. §10.6: SEC-43 completo e IP fija con SAN.
- `apps/backend/pnpm-workspace.yaml` + lockfile — overrides (multer 2.5, body-parser 1.20.9, qs, proxy-addr, path-to-regexp 0.1.13, lodash): `pnpm audit --prod` sin high/critical.
- `apps/backend/src/common/http/safe-file-interceptor.ts` (+ spec) — multer ≥ 2.1 cambió sus textos y Nest 10 los traducía a 500; ahora por `code`. Usado en el logo y en el audio del asistente.
- `apps/backend/src/settings/` — `LogoProcessingGate` (`lib/serial-queue.ts`): tope de 8 (503) y uno por taller (429), antes del limitador. `rate-limiters.ts` (`LogoRetryAfterException`) y el filtro. Tests de la cola, HTTP y Ultra HDR.
- `apps/backend/src/push/` — `PUSH_AGENT` (agente HTTPS propio) en cada envío + test. `push-preferences-isolation.spec.ts` (qa).
- `apps/frontend/src/shared/pwa/` — `sw-kill-switch.test.ts` (ejecuta el bloque del doc en un SW simulado) y `no-vite-svg.test.ts` (qa).
- `docker/proxy/caddy/internal.Caddyfile` — `default_sni {$APP_DOMAIN}` (dedicada con IP fija: sin SNI fallaba el handshake). `docker-compose.instance.yml` regenerado. Caso nuevo en `proxy-tls.test.sh`.
- `.claude/skills/release-check/SKILL.md` — 7b: `pnpm audit --prod`, Node fuera de soporte, greps de TLS y proxy.
- `docs/` — `architecture/{security,backend}.md` (SEC-36 a SEC-45, excepción de preferencias), `decisions/LOG.md` (D-299 a D-308; D-273 sustituida en parte). `.gitignore`: `taller-root.crt`.

**Decisiones** (D-299 a D-308): overrides aquí (usuario); Node 20 a tarea aparte (usuario, SEC-45); endurecer la cola (usuario); aceptar ruta tras login (usuario), logo TV sin LRU y react-router 7.13; agente propio; Ultra HDR sin 422; interruptor sin `claim`; `default_sni`.

**Verificación**
- Backend: `pnpm build` ✅ · jest de las suites de E-04 + `common` 94 suites / 2.548 ✅ · completa: 21 fallos en 6 suites, los de siempre (customers, vehicles, capacity, tenant-isolation) · `pnpm audit --prod`: 4 moderados (Nest 11) · grep TLS vacío · eslint sin `--fix` ✅.
- Front: Vitest 310/310 ✅ · `node --test server.test.cjs` 7/7 ✅ · build ✅ (qa).
- `proxy-tls.test.sh` ✅ (con el caso IP sin SNI, que fallaba antes del arreglo) · `nginx-routes.test.sh` ✅ · `env-check.test.sh` ✅ · `generate.mjs --check` ✅.
- Stack `taller-tls-local` en `https://192.168.1.130`: certificado con la IP en el SAN, `sw.js`, `/` y `offline.html` con `no-cache`, `camera=(self)`, VAPID activo.

**Incidencias**
- `pnpm install` con store temporal y `prisma generate` con los motores copiados al scratchpad (caché de Prisma de root, EACCES).
- `.env.prod.local` cambiado (IP de la LAN y VAPID); copia del original en el scratchpad de la sesión.

**Pendiente / riesgos**
- La matriz de dispositivos (abajo) y el resultado del WebAPK en LAN para `deployment-vps.md` §10.6.
- SEC-45 (Node 20) y la subida de `react-router` / Nest 11: tareas aparte.
- SEC-02 (login sin rate limit, P0) sigue bloqueando el lanzamiento a clientes (fuera de E-04).

**Resultado final:** hecho (opus/high, modo plan). El usuario aprobó cerrar **sin ejecutar la matriz de dispositivos**: queda como pendiente suyo; cada ✘ → bug con `/nuevo-prompt`.

---

## Guion de la prueba en dispositivos (la rellena el usuario)

### Preparación (una vez)

Stack `taller-tls-local` = `docker-compose.prod.yml` + `.env.prod.local` (modo `internal`, `APP_DOMAIN=192.168.1.130`, VAPID activado). La misma pila cubre la matriz y el caso «dedicada en LAN».

```bash
cd /Users/sergio/Code/gestion-taller
dc() { docker compose -f docker-compose.prod.yml --env-file .env.prod.local "$@"; }   # zsh: función, no variable
dc up -d --build                    # sin -v: conserva BD y caddy_data (la raíz)
dc cp proxy:/data/caddy/pki/authorities/local/root.crt ./taller-root.crt   # no se commitea
```

- **Mac (escritorio Chrome)**: la raíz ya está en el llavero (es la misma CA). Abre `https://192.168.1.130`.
- **Android**: pásale `taller-root.crt` (AirDrop/Drive/correo) → Ajustes → Seguridad → Cifrado y credenciales → Instalar certificado → Certificado de CA. Abre `https://192.168.1.130` en Chrome: sin aviso de certificado.
- **iPhone**: abre el fichero → instala el perfil (Ajustes → General → VPN y gestión de dispositivos) → Ajustes → General → Información → Ajustes de confianza de certificados → activa la raíz. Abre `https://192.168.1.130` en Safari.
- Móviles y Mac en la misma wifi. Si la IP del Mac cambia, hay que cambiar `APP_DOMAIN` y reinstalar la app.
- Taller **«Taller PWA»** (ya tiene logo), entrando con `admin@taller.com` (SUPERADMIN). Crea en Ajustes > Usuarios un **MECHANIC** y un **RECEPTIONIST** (el RECEPTIONIST sirve para «otro usuario en el mismo dispositivo»).
- Prueba en **horario del taller** (Ajustes > Horario): la alerta de tiempo en estado solo sale con el taller abierto (D-267).

### Matriz (✔ / ✘ / — y observación)

| # | Caso | Cómo | Android Chrome | iPhone Safari 16.4+ | Escritorio Chrome |
|---|---|---|---|---|---|
| 1 | Login en navegador: sin opción de instalar ni logo | Abrir `https://192.168.1.130` sin sesión | | | |
| 2 | Tras el login: «Instalar app» (aviso del navegador o pasos en iOS) | Menú de usuario → «Instalar app» | | | |
| 3 | Icono y nombre del taller en la pantalla de inicio o el lanzador | Tras instalar. **Anotar en Android: WebAPK o acceso directo con insignia de Chrome** | | | |
| 4 | Abrir sin sesión: login con logo y nombre | En la app instalada, «Cerrar sesión» y volver a abrirla desde el icono (iPhone: primer arranque) | | | |
| 5 | Micrófono del asistente en modo app | Asistente → dictar | | | |
| 6 | Cámara: permiso concedible | Escritorio: consola `await navigator.mediaDevices.getUserMedia({video:true})`. Móvil: depuración remota (`chrome://inspect` / Safari > Desarrollo) con la misma línea | | | |
| 7 | Activar avisos y aviso de prueba | `/cuenta/app` → «Activar avisos» → «Enviar aviso de prueba» (iPhone: solo dentro de la app instalada) | | | |
| 8a | Aviso real: por aprobar | Con un MECHANIC (o RECEPTIONIST) el asistente deja un borrador «Por aprobar» → llega al ADMIN | | | |
| 8b | Aviso real: asignación | El ADMIN asigna una visita o mano de obra al MECHANIC suscrito → llega al MECHANIC | | | |
| 8c | Aviso real: alerta en estado | Tablero → columnas → «Avisar tras» = 5 min en un estado con una OT → en ≤ 10 min llega al ADMIN | | | |
| 9 | Tocar el aviso abre la pantalla correcta (y tras el login si no había sesión) | Tocar 8a/8b/8c; repetir con la sesión caducada (caso 11) | | | |
| 10 | «Cerrar sesión»: dejan de llegar avisos y se cierran los mostrados | Con avisos en pantalla, «Cerrar sesión» → repetir 8b | | | |
| 11 | JWT caducado (sin cerrar sesión): siguen llegando y tocar lleva al login | DevTools → Application → Local Storage → borrar el token (no «Cerrar sesión») → repetir 8b y tocar | | | |
| 12 | «Quitar» un dispositivo desde otro: ese deja de recibir | En el escritorio, `/cuenta/app` → Mis dispositivos → «Quitar» el móvil → repetir 8b | | | |
| 13 | Interruptor de emergencia del SW: el SW desaparece | Ver «Interruptor» abajo. Comprobar DevTools > Application > Service workers vacío (móvil: depuración remota) | | | |
| 14 | Otro usuario en el mismo dispositivo: solo recibe los suyos | Cerrar sesión, entrar con el RECEPTIONIST, activar avisos → 8b al MECHANIC no llega aquí | | — | |
| 15 | Modo avión: «Sin conexión» y «Reintentar» | Modo avión → abrir la app / navegar → «Reintentar» al volver | | | |
| 16 | Versión nueva: aviso «Actualizar» y recarga | Ver «Versión nueva» abajo | | | |
| 17 | Cambiar el logo: el icono se actualiza (Android/escritorio) o hay que reinstalar (iOS) | Ajustes > Empresa → subir otro logo → abrir la app instalada | | reinstalar | |

**Payload descifrado** (una vez, en escritorio): DevTools → Application → Push Messaging → «Start recording» → provocar 8a, 8b y 8c → el JSON solo lleva `v`, `kind`, `title`, `body`, `url`, `tag` e `icon`, **sin matrícula, nombre ni teléfono**. Resultado: ___

### Dedicada en LAN (`internal` + IP fija)

| Comprobación | Android | iPhone |
|---|---|---|
| Raíz instalada y `https://192.168.1.130` sin aviso | | |
| Instalación: WebAPK o acceso directo (Android) / icono (iPhone) | | |
| SW registrado y «Sin conexión» con el servidor apagado (`dc stop frontend`; luego `dc start frontend`) | | |
| Push con salida a internet (caso 7) | | |
| **Sin VAPID**: la sección de avisos no aparece en `/cuenta/app` (ver abajo) | | |

### Comandos de los casos

**Interruptor de emergencia (13)**: pega el bloque de `docs/deployment-vps.md` §10.9 en `docker/proxy/caddy/common.caddy`, dentro de `(app) {`, antes de `handle_path /api/* {`. Después:
```bash
dc run --rm --no-deps proxy caddy validate --config /etc/caddy/internal.Caddyfile --adapter caddyfile
dc up -d --no-deps --force-recreate proxy
curl -sk https://192.168.1.130/sw.js | head -c 120     # debe salir el sw de baja
# Abre la app instalada en cada dispositivo → se recarga sin SW. Después, revertir:
git checkout docker/proxy/caddy/common.caddy && dc up -d --no-deps --force-recreate proxy
# Abre la app otra vez → vuelve a registrar el SW normal.
```

**Versión nueva (16)**: cambia `offline.html` (va en el precache) para que cambie `sw.js`:
```bash
echo '<!-- prueba T-0039 -->' >> apps/frontend/public/offline.html
dc up -d --build --no-deps frontend
# Con la app abierta en cada dispositivo: aviso «Hay una versión nueva» → «Actualizar» → recarga.
git checkout apps/frontend/public/offline.html && dc up -d --build --no-deps frontend
```

**Rotar la clave pública del taller** (opcional, `deployment-vps.md` §10.9):
```bash
dc exec backend pnpm tenant:app-key --rotate <tenantId>
# La app instalada pierde el icono del taller hasta que se abre con la sesión iniciada.
```

**Sin VAPID** (dedicada sin salida a internet):
```bash
WEB_PUSH_VAPID_PUBLIC_KEY= WEB_PUSH_VAPID_PRIVATE_KEY= WEB_PUSH_SUBJECT= dc up -d --no-deps --force-recreate backend
dc logs backend | grep -i push | tail -3   # warn: avisos desactivados
# /cuenta/app: solo «Instalar app». Después, volver a activarlo:
dc up -d --no-deps --force-recreate backend
```

### Resultado
_(lo rellena el usuario; cada ✘ → bug con `/nuevo-prompt` o arreglo aquí con su test)_
