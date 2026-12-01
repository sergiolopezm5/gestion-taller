---
id: T-0021
titulo: HTTPS en el taller, con cabeceras de seguridad y CORS estricto (SEC-06)
fase: F4-lanzamiento
tipo: security
feature: F-CFG
prioridad: P1
estado: preparado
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

- [ ] Modo de TLS por entorno para `docker-compose.prod.yml` y `docker-compose.instance.yml`: `auto` (certificado automático para `APP_DOMAIN`), `off` (HTTP, LAN o desarrollo) y `external` (detrás de un proxy del cliente, confiando en `X-Forwarded-Proto`). Valor por defecto que no rompa el despliegue actual
- [ ] En `auto`: el 80 redirige al 443, certificado renovado solo, HTTP/2, y `client_max_body_size` (16 MB) y `/api` iguales que hoy
- [ ] Cabeceras: HSTS (empezar con `max-age` corto y subirlo después), `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`/`X-Frame-Options` y `Permissions-Policy` con `microphone=(self)`. CSP solo si no rompe la app (si no, queda anotada como pendiente)
- [ ] Backend: `trust proxy` correcto y CORS estricto en producción (sin IPs privadas salvo que un flag lo permita, para dedicados en LAN)
- [ ] Convivencia con la plataforma en el mismo VPS: la solución deja escrito quién tiene el 443 (proxy frontal común por nombre de host o plataforma a otro VPS) y no rompe el despliegue de la plataforma descrito en §11
- [ ] Pantallas TV (`/display/:token`): siguen funcionando tras la redirección a HTTPS (navegadores de TV antiguos)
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

- ¿Por qué se revirtió el intento con Caddy y TLS (jun-2026)? Condiciona la solución
- Quién tiene el 443 en el VPS: el proxy del taller como frontal común (la plataforma detrás, por nombre de host) o el taller solo y la plataforma a otro VPS cuando se despliegue
- Caddy o nginx con certbot para el proxy del taller
- Dedicados en LAN sin dominio: ¿HTTP sin asistente de voz, o certificado propio (CA interna)?

## Plan sugerido por agente

1. **Sesión principal**: resolver las decisiones abiertas con el usuario y plantear el diseño del proxy
2. **backend**: proxy con modos de TLS, cabeceras, `trust proxy`, CORS estricto con su flag, tests y docs de despliegue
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
