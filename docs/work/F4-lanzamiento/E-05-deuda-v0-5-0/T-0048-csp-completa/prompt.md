---
id: T-0048
titulo: Aplicar la CSP completa en el proxy (resto de SEC-06)
fase: F4-lanzamiento
tipo: security
feature: F-CFG
prioridad: P1
estado: preparado
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: opus
  esfuerzo: medium
  modo: plan
  comando: claude --model opus --effort medium --permission-mode plan
agentes: [frontend, qa, security]
rama: fix/T-0048-csp-completa
depende_de: [T-0043]
---

# T-0048 · CSP completa (resto de SEC-06)

## Cómo lanzarlo

`claude --model opus --effort medium --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0048`.
¿Por qué esta configuración? Una CSP mal ajustada rompe la app, la TV o la PWA en producción: hay que probar cada pantalla antes de aplicarla.

## Objetivo

La CSP completa está en `Content-Security-Policy-Report-Only` desde T-0021 y solo se aplica la mínima (`frame-ancestors`, `object-src`, `base-uri`). Pasar la completa a aplicada, ajustada a lo que hoy usan la app, la TV, el service worker, los avisos push y la subida del logo. Es lo que queda de SEC-06 que depende del código (TLS en el VPS lo activa el usuario).

## Contexto mínimo (leer solo esto)

- `docs/architecture/security.md` SEC-06 y SEC-41; `docs/deployment-vps.md` §10.
- `docker/proxy/caddy/common.caddy:12-13` — CSP mínima aplicada y la completa en `Report-Only`.
- `docker/images/nginx.conf` y `apps/frontend/server.cjs` — otras vías de servir el front (modo build y desarrollo).
- Recursos a revisar: `img-src https:` (logo externo de respaldo en la TV, SEC-10), `blob:` (firmas, cámara), `worker-src` (SW), `style-src 'unsafe-inline'` (Radix/Tailwind), `connect-src` (API y push).

## Requisitos / criterios de aceptación

- [ ] Recorrido con la CSP en `Report-Only` y la consola abierta por: login, Inicio, tablero, OT con firma y fotos, calendario, asistente con micrófono, Ajustes > Empresa (logo), TV, instalar PWA y aviso push. Cada violación anotada en el log y resuelta en el código o en la política.
- [ ] Política aplicada (`Content-Security-Policy`), lo más estricta posible: sin `unsafe-eval`; `unsafe-inline` en `style-src` solo si es imprescindible y justificado.
- [ ] Misma política en Caddy, `nginx.conf` y `server.cjs` donde aplique, con tests de cabeceras como los de SEC-41.
- [ ] Interruptor documentado para volver a `Report-Only` por entorno si algo falla en un cliente.
- [ ] Docs: SEC-06 actualizado (CSP cerrada; queda el TLS del VPS, del usuario).
- [ ] Changelog (Seguridad): «La app aplica una política de seguridad de contenidos más estricta en el navegador.»

## Fuera de alcance

- Endpoint propio de informes CSP (proponer si hace falta).
- TLS en el VPS.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ¿Se mantiene el logo por URL externa (`img-src https:`) o se exige el logo subido (SEC-10)?

## Plan sugerido por agente

1. **frontend**: recorrido, violaciones y ajustes del código.
2. **qa**: tests de cabeceras y prueba en Docker local con TLS `internal`.
3. **security**: revisión de la política.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && bash scripts/production/tests/proxy-tls.test.sh
docker-compose up --build   # recorrido manual con la consola del navegador abierta
```
