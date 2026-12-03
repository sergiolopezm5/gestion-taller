---
id: T-0021
titulo: HTTPS en el taller, con cabeceras de seguridad y CORS estricto (SEC-06)
fase: F4-lanzamiento
tipo: security
feature: F-CFG
prioridad: P1
estado: hecho
creado: 2026-12-01
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, security]
rama: chore/T-0021-https-taller
depende_de: []
---

# T-0021 · HTTPS en el taller, con cabeceras de seguridad y CORS estricto (SEC-06)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0021`.
¿Por qué esta configuración? Infraestructura y seguridad en producción, con un intento anterior revertido: hay que planificar antes de tocar nada.

## Objetivo

Que la app del taller se sirva por HTTPS con certificado automático, redirección desde HTTP, cabeceras de seguridad y CORS estricto. Es el requisito para el micrófono del asistente de voz (E-02: el navegador solo da `getUserMedia` en contexto seguro) y cierra SEC-06. Tiene que valer para SaaS y para instalaciones dedicadas (regla 10 de `CLAUDE.md`): dominio y modo de TLS por entorno, nada fijo en el código.

## Estado real del VPS de producción (2026-12-03, aportado por el usuario)

- Host `gestion.lopezmilan.es`, repo en `/opt/gestion-taller`, proyecto compose `gestion-taller` con `docker-compose.prod.yml`: contenedores `gestion-taller-{proxy,frontend,backend,postgres}-1`. Solo el proxy (nginx 1.27) publica puertos: **80** (`docker-proxy`, IPv4 e IPv6).
- **Nada escucha en el 443** y `ufw` ya lo permite (`80/tcp` y `443/tcp`, v4 y v6). Falta confirmar el firewall del panel de Arsys y el DNS.
- El frontend se construye con `VITE_API_BASE_URL=/api` (relativo): pasar a HTTPS **no obliga a reconstruir** el frontend.
- Las variables viven en **`.env.prod`**, no en `.env`: es lo normal. `deploy.sh` y la guía usan `--env-file .env.prod`; `docker compose` solo lee `.env` por defecto, así que un `docker compose -f docker-compose.prod.yml …` a mano **sin `--env-file .env.prod`** falla con «DATABASE_URL is required»
- Ojo con el fichero `docker-compose.yml` (sin `.prod`): es el de **desarrollo** (nombres `gestion_taller_*`, puertos 5432, 3000 y 8080 publicados, `postgres:postgres`). No es lo que corre en el VPS y **no debe levantarse allí** (expondría la base de datos y la API)
- **Comprobado por el usuario el 2026-12-03:** stack sano (`ps`: los 4 servicios `healthy`); `dig +short gestion.lopezmilan.es` → `212.227.107.105`; `.env.prod` ya tiene `APP_DOMAIN=gestion.lopezmilan.es` y `CORS_ALLOWED_ORIGINS=http://212.227.107.105,http://gestion.lopezmilan.es,https://gestion.lopezmilan.es` (el origen `https` ya está); `nc -vz gestion.lopezmilan.es 443` desde fuera → `Connection refused` (llega al host y no hay nada escuchando; un firewall que descarta daría *timeout*). Con un servidor de prueba en el 443 del VPS (`sudo timeout 60 python3 -m http.server 443`), `nc -vz gestion.lopezmilan.es 443` desde fuera → `succeeded`: ni `ufw` ni el firewall de Arsys bloquean el 443, y el dominio llega a este VPS. `dig +short AAAA gestion.lopezmilan.es` → vacío (Let's Encrypt validará por IPv4) y `dig +short CAA lopezmilan.es` → vacío (cualquier CA puede emitir). **No queda ningún requisito de red ni de DNS pendiente**: si falla, el fallo está en la configuración del proxy, no en el entorno
- No editar ficheros del repo a mano en el VPS: el despliegue es `git fetch --tags` y `git checkout vX.Y.Z`, y un árbol sucio lo rompe. Todo cambio va por la rama de esta tarea y un tag

### El intento anterior (2026-06-27)

`git show fbb6d57` («Caddy proxy for SSL») sustituyó el `proxy` de nginx por `caddy:2-alpine` publicando 80 y 443, con `{$APP_DOMAIN}` y los volúmenes `caddy_data` y `caddy_config`; `0d6e62b` lo revirtió **el mismo día**. El motivo no está escrito. Por el patrón (rollback inmediato) lo probable es que no se obtuviera el certificado: DNS aún sin apuntar, 80/443 cerrados en el firewall del proveedor, o el contenedor `proxy` marcado `unhealthy` y arrastrando el despliegue. Hay que **comprobarlo antes de reintentar** (ver "Comprobaciones previas")

## Contexto mínimo (leer solo esto)

- `docs/architecture/security.md` §SEC-06 y `docs/architecture/deployment-models.md` (fila "TLS / dominio")
- `docs/deployment-vps.md` §10 (cambio a dominio), §11.1 y §11.8 (la plataforma y el 443), §12 (despliegue por imagen)
- `docs/decisions/LOG.md` D-050 (Caddy de la plataforma en el 443, proxy frontal común pendiente) y D-028 (plataforma a otro VPS antes de clientes)
- `docker/proxy/nginx.prod.conf` — proxy actual solo en el 80
- `docker/proxy/Caddyfile` — restos del intento anterior con Caddy (revertido; sin uso en ningún compose)
- `docker-compose.prod.yml:88-95` (servicio `proxy`) y `docker-compose.instance.yml:85` (puertos del compose de instancia, T-0007)
- `apps/backend/src/main.ts:9-46` — CORS (`CORS_ALLOWED_ORIGINS`, admite IPs privadas siempre)
- `docker-compose.platform.yml:139` — Caddy de la plataforma

## Requisitos / criterios de aceptación

- [ ] **Comprobaciones previas** (script o sección de la guía que el usuario ejecuta antes del cambio y que dice qué falla): `dig +short <dominio>` devuelve la IP pública del VPS (IPv4 y, si hay AAAA, IPv6); el 80 y el 443 responden **desde fuera** (no solo `ufw`; también el firewall del panel de Arsys); no hay otro proceso en el 80/443; `.env.prod` tiene `APP_DOMAIN`
- [ ] Modo de TLS por entorno para `docker-compose.prod.yml` y `docker-compose.instance.yml`: `auto` (certificado automático para `APP_DOMAIN`), `off` (HTTP, LAN o desarrollo) y `external` (detrás de un proxy del cliente, confiando en `X-Forwarded-Proto`). Valor por defecto que no rompa el despliegue actual
- [ ] El proxy que escucha el 80 y el 443 es **uno solo** (el 80 ya lo usa nginx: Caddy no puede coexistir con él en ese puerto); si se mantiene nginx para `off`, la guía lo deja claro y el compose elige uno con una variable. El certificado vive en un **volumen con nombre** (`caddy_data`) para no agotar los límites de Let's Encrypt al recrear contenedores; la guía avisa de que `docker compose down -v` lo borra
- [ ] El healthcheck del proxy **no** puede marcar `unhealthy` por no tener aún el certificado ni arrastrar a `backend`/`frontend` (`depends_on`): un fallo de ACME deja la web en HTTP o sin servir, pero no tumba el stack
- [ ] **CORS al pasar a HTTPS (crítico):** las peticiones `POST/PATCH/PUT/DELETE` del navegador llevan `Origin: https://<dominio>`; con `CORS_ALLOWED_ORIGINS=http://…` el backend las rechaza (solo admite en claro `localhost` y las IP privadas). `CORS_ALLOWED_ORIGINS` admite varios orígenes separados por comas: durante la transición, `https://<dominio>,http://<dominio>`, y al terminar solo `https`. La guía y `.env.prod.example` lo dicen, y `deploy.sh` avisa si `APP_DOMAIN` está y el origen `https` no aparece
- [ ] En `auto`: el 80 redirige al 443, certificado renovado solo, HTTP/2, y `client_max_body_size` (16 MB) y `/api` iguales que hoy
- [ ] Cabeceras: HSTS (empezar con `max-age` corto y subirlo después), `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`/`X-Frame-Options` y `Permissions-Policy` con `microphone=(self)`. CSP solo si no rompe la app (si no, queda anotada como pendiente)
- [ ] Backend: `trust proxy` correcto y CORS estricto en producción (sin IPs privadas salvo que un flag lo permita, para dedicados en LAN)
- [ ] Convivencia con la plataforma en el mismo VPS: la solución deja escrito quién tiene el 443 (proxy frontal común por nombre de host o plataforma a otro VPS) y no rompe el despliegue de la plataforma descrito en §11
- [ ] Pantallas TV (`/display/:token`): siguen funcionando tras la redirección a HTTPS (navegadores de TV antiguos)
- [ ] Con `.env.prod` en el VPS (no hay `.env`): todos los comandos de la guía usan `--env-file .env.prod` o pasan por `deploy.sh`; se añade una nota «por qué no hay `.env`» y la advertencia de no levantar `docker-compose.yml` (desarrollo) en el VPS
- [ ] Procedimiento de paso a producción en `deployment-vps.md`: DNS, firewall de Arsys y `ufw` (443), backup, despliegue, comprobaciones y **vuelta atrás a HTTP** en un paso
- [ ] Tests: CORS (origen permitido, IP privada rechazada en producción y aceptada con el flag); prueba local del stack con TLS (`docker compose` con certificado de pruebas o `tls internal`)
- [ ] Docs: `deployment-vps.md` §10 y §11.8, `deployment-models.md`, `security.md` (SEC-06 cerrado o parcial con lo que quede), `release-chain.md` si cambia el compose de instancia
- [ ] Changelog: La app del taller funciona con HTTPS (conexión cifrada); necesario para el asistente de voz

## Fuera de alcance

- El asistente de voz (E-02)
- Mudar la plataforma a otro VPS (tarea aparte, SEC-16)
- Rate limiting (SEC-02)
- Ejecutar el cambio en el VPS: la tarea entrega el mecanismo y el procedimiento; el paso a producción lo hace el usuario

## Decisiones abiertas (preguntar al usuario antes de implementar)

- **Por qué se revirtió Caddy en junio:** no consta. ¿Recuerdas el síntoma (certificado que no llegaba, `unhealthy`, pantalla en blanco, la TV dejó de verse)? Si no, las comprobaciones previas lo averiguan antes de tocar nada. Mientras tanto, el síntoma que importe se convierte en un criterio de aceptación
- **Quién tiene el 443 en el VPS.** Hoy está libre y la plataforma no está desplegada aquí. Recomendación: el proxy del taller se queda el 80 y el 443 ahora y la plataforma se despliega en **otro VPS** (D-028, SEC-16); así no hace falta proxy frontal común. Si la plataforma tuviera que ir antes en este VPS, hay que decidir el proxy común antes (D-050)
- **Caddy en todos los modos o nginx para `off`.** Recomendación: Caddy en todos los modos, con un Caddyfile por modo elegido con una variable: un solo proxy y renovación automática, y nginx desaparece del compose. Alternativa: dos proxies y un perfil de compose
- **Pantallas TV (`/display/:token`).** Si un navegador de TV antiguo no valida el certificado de Let's Encrypt, la redirección a HTTPS las deja sin imagen. Recomendación: probarlas **antes** de forzar la redirección; si fallan, dejar `/display/` y su API accesibles también por HTTP (con el token como único control, como hoy)
- **Dedicados en LAN sin dominio:** ¿HTTP sin asistente de voz, o certificado propio (CA interna, `tls internal`)? Recomendación: HTTP y texto en esta tarea; CA interna como mejora aparte

## Plan sugerido por agente

1. **Sesión principal**: preguntar al usuario los síntomas del intento de junio, ejecutar o pedirle las comprobaciones previas, resolver las decisiones abiertas y plantear el diseño del proxy; no tocar el VPS
2. **backend**: proxy con modos de TLS (compose, Caddyfile por modo, volumen de certificados, healthcheck que no arrastra), cabeceras, `trust proxy`, CORS estricto con su flag y el aviso de `deploy.sh`, tests y docs de despliegue (con la nota de `.env.prod` y la advertencia del compose de desarrollo)
3. **security**: revisar el diff (TLS, cabeceras, CORS, convivencia con la plataforma) y el procedimiento de vuelta atrás

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test -- cors
docker compose -f docker-compose.prod.yml --env-file .env.prod config >/dev/null
# Stack local con TLS de pruebas y comprobaciones:
curl -sI http://localhost/ | grep -i "^location: https"
curl -skI https://localhost/ | grep -iE "strict-transport-security|permissions-policy|x-content-type-options"
curl -skI https://localhost/api/ | head -1
node scripts/docs/generate.mjs --check
```
