# T-0042 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-13 · iteración 1 · Opus/esfuerzo alto (sesión principal) + agentes backend, frontend, qa y security

**Resultado:** hecho. SEC-02 cerrado en la app del taller; SEC-14 cerrado en tiempos y respuestas (residual P3 aceptado). Sin commit ni merge (lo hace el usuario).

**Causa**
- `POST /auth/login` no limitaba intentos (fuerza bruta). Sin bcrypt si el email no existía (SEC-14).

**Cambios**
- `apps/backend/prisma/schema.prisma` y `migrations/20261213140000_login_throttle/` — tabla `LoginThrottle` (`keyHash` PK, `failedCount`, `lockedUntil`, `lastFailedAt`), aditiva, sin `tenantId`.
- `src/auth/login-throttle.service.ts` — `reserveAttempt` (upsert atómico con `WHERE` no bloqueada), `reset`, `deleteStale`. Falla si falta `JWT_SECRET`.
- `src/auth/lib/login-lockout.ts` — lógica pura: umbral 10, 1 min doblando hasta 15 min, memoria 24 h, `maskEmail`.
- `src/auth/login-ip-limiter.ts` — 50 fallos/15 min por IP, en memoria. `reserve` síncrono; `release` si acierta; aviso en log una vez por bloqueo.
- `src/auth/login-throttled.exception.ts` — 429 idéntico para todos los casos.
- `src/settings/lib/rate-limiters.ts` — `refund` protegido en `FixedWindowLimiter`.
- `src/auth/auth.service.ts` — orden IP → cuenta → `bcrypt.compare` siempre (`fakeHash` si no existe) → 401/429 → `reset` y `release`.
- `src/auth/auth.controller.ts` — pasa `req.ip`; 429 con `Retry-After` y `no-store`.
- `src/auth/auth-sessions-cleanup.service.ts` — cron `login-throttle-cleanup` (03:50).
- `src/auth/login-throttle.http.spec.ts` (nuevo) — fuerza bruta, email inexistente, reinicio a las 24 h, ráfaga en paralelo, `X-Forwarded-For` con `TRUST_PROXY` 1 y 0.
- Ampliados: `auth.service.spec.ts`, `auth.controller.spec.ts`, `auth-session.http.spec.ts`, `src/testing/fake-auth-sessions-prisma.ts`.
- `apps/frontend/src/features/auth/lib/login-error.ts` (nuevo) y `components/login-form.tsx` — «Demasiados intentos. Prueba de nuevo en N minutos» con `retryAfterSeconds`; si no llega, «en unos minutos»; resto, genérico. Tests en `login-form.test.tsx`.
- `scripts/production/lib.sh` — aviso de `external` con `private_ranges` menciona el límite por IP del login.
- `docs/deployment-vps.md` — fila `TALLER_TRUSTED_PROXIES`. Sin variables de entorno nuevas.

**Contrato**
- Credenciales malas sin bloqueo → 401 idéntico exista o no el email.
- Bloqueo por cuenta o IP, o el fallo que lo dispara → 429 `{statusCode, message: 'Demasiados intentos. Prueba de nuevo en unos minutos', retryAfterSeconds}` + `Retry-After` + `Cache-Control: no-store`. El 10.º fallo ya da 429.
- Login correcto → sesión y se borra el contador de la cuenta.

**Decisiones**
- D-400 a D-404 (contador en BD por cuenta y en memoria por IP; umbrales; sin desbloqueo por ADMIN; `external` con aviso y riesgo aceptado; reserva atómica antes de bcrypt).

**Revisión de security**
- Primera vuelta: NO APTO. P1: ráfaga en paralelo esquivaba los dos límites (se comprobaba al inicio y se contaba después de bcrypt). Corregido con reserva atómica antes de comparar.
- Segunda vuelta: APTO. Tres P3 corregidos: aviso de log en bloqueo por IP; espera calculada en JS (no depende de la zona horaria de la BD); `Number()` sobre constantes del SQL.

**Verificación**
- Backend: lint ✅, build ✅, 171 suites / 3931 tests ✅.
- Frontend: lint ✅, build ✅, 1162 tests vitest ✅ y 7 node ✅.
- `generate.mjs --check` ✅.
- Manual en Docker local: 9 × 401 y luego 429 con `Retry-After: 60`; aviso en log con email enmascarado.

**Pendiente / riesgos aceptados**
- DoS de bloqueo de una cuenta ajena: 15 min como mucho, renovables mientras dure el ataque (D-400).
- La BD debe estar en UTC (hoy lo está); la espera se calcula en JS.
- Ningún test automático compara la fórmula SQL con la de JS contra Postgres real; probado a mano.
- La tabla crece con emails distintos durante 24 h; freno: límite por IP.
- Rotar `JWT_SECRET` pone a cero los contadores de cuenta.
- Sin desbloqueo por ADMIN (D-402); posible mejora.
- SEC-14 residual: 409 al dar de alta un usuario con email de otro taller (email único global).
- Siguiente en la épica: T-0043 (Node LTS, preparado).
