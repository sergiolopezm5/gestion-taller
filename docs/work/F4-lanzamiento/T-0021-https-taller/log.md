# T-0021 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-03 · iteración 1 · Opus 5.5/high

**Resultado:** hecho — proxy Caddy con TLS por entorno, cabeceras, CORS estricto y guía de paso a HTTPS. Activar TLS en el VPS lo hace el usuario.

**Cambios**
- `docker/proxy/caddy/` — Caddyfile por modo (`off`, `auto`, `internal`, `external`) + `common.caddy`; sustituye a `docker/proxy/Caddyfile` y `nginx.prod.conf` (borrados).
- `docker-compose.prod.yml`, `docker-compose.yml`, `docker-compose.instance.yml` — proxy Caddy (imagen fijada por digest); prod `read_only`, healthcheck al admin de Caddy; instancia con configs en línea, sin `read_only`, frontend sin `ports`.
- `scripts/production/caddy-instance-configs.mjs` — genera los configs de la instancia; `--check` en el gate de `release.yml`.
- `scripts/production/deploy.sh`, `lib.sh` — `check_proxy_settings` y `caddy validate` antes de recrear el proxy.
- `scripts/production/check-tls-prereqs.sh` — comprobaciones previas (nuevo).
- `apps/backend/src/config/{cors,trust-proxy,configure-http}.ts` — CORS estricto, 403 JSON sin traza, `TRUST_PROXY` por entorno, sin `X-Powered-By`; `/api/health` e `/api/internal*` → 404 también en build.
- `apps/frontend/src/app/route-error-page.tsx` — «Ir al inicio» con navegación completa.
- `.env.prod.example`, `.env.instance.example`, `scripts/release/smoke-instance.sh`, `.github/workflows/release.yml` — variables nuevas y gate.
- Tests: `scripts/production/tests/proxy-tls.test.sh` y `check-tls-prereqs.test.sh` (nuevos); `deploy-build-mode` y `deploy-image-mode` ampliados; jest de cors y trust-proxy.
- Docs: `deployment-vps.md` (§10 reescrito), `architecture/{security,deployment-models,release-chain,platform,testing}.md`.

**Decisiones**
- D-168 a D-176 (`decisions/LOG.md`). D-168 sustituye la parte pendiente de D-050; ADR 0004 existente.

**Verificación**
- `proxy-tls.test.sh` 90 ✅ · `deploy-build-mode.test.sh` ✅ (16 + casos de seguridad) · `deploy-image-mode.test.sh` 48 ✅
- `check-tls-prereqs.test.sh` 31+1 ✅ · `caddy-instance-configs --check` ✅
- jest cors + trust-proxy 18 ✅ · backend build ✅ · lint de los ficheros nuevos ✅ · frontend build ✅
- `smoke-instance.sh --build` ✅
- Stack local con `deploy.sh` en modo `internal`: http→302 https ✅, HTTP/2 ✅, HSTS 300 ✅, cabeceras ✅, `/tv` por http 200 ✅, `/api/health` 404 ✅, origen ajeno 403 ✅
- Suite completa del backend: 6 suites / 21 tests fallan (customers, vehicles, capacity, tenant-isolation), preexistentes y ajenos a lo cambiado.
- `pnpm lint` del frontend: 15 errores preexistentes.
- Security: NO APTO (P1: el comando de prueba del 443 servía el directorio actual) → corregido → APTO.
- Incidencia: `pnpm lint` del backend (lleva `--fix`) reformateó 127 ficheros; revertido con OK del usuario. En `apps/backend` usar `pnpm exec eslint <ficheros>` sin `--fix`.

**Pendiente / riesgos**
- Activar TLS en el VPS (usuario, `deployment-vps.md` §10, con staging y redirect off primero).
- CSP completa en `Report-Only` (sin endpoint de informes).
- SEC-06: `X-Forwarded-For` falseable en `external` con `private_ranges`; `deploy.sh` no comprueba 80/443 libres (lo hace `check-tls-prereqs.sh`).
- HTTP-01 con sitio `http://` explícito sin probar contra Let's Encrypt real (queda TLS-ALPN-01).
- Compose ≥ 2.23.1 en instancias. El 443 se publica también en `off`.
- Asistente de voz en móvil sin probar hasta activar HTTPS (E-02).
