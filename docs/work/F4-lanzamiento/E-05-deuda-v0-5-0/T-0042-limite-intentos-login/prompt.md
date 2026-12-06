---
id: T-0042
titulo: Límite de intentos en el login de la app del taller (SEC-02)
fase: F4-lanzamiento
tipo: security
feature: F-AUTH
prioridad: P0
estado: preparado
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [security, backend, frontend, qa, security]
rama: feat/T-0042-limite-intentos-login
depende_de: [T-0040, T-0041]
---

# T-0042 · Límite de intentos en el login (SEC-02)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0042`.
¿Por qué esta configuración? P0 de seguridad en auth; hay que decidir dónde vive el contador y cómo se ve la IP real detrás del proxy.

## Objetivo

`POST /auth/login` de la app del taller no limita los intentos: permite fuerza bruta sobre contraseñas. Es el único P0 abierto y bloquea abrir la app a talleres clientes. La plataforma ya lo resolvió en T-0004 (límite por IP y por cuenta, bloqueo con espera creciente): reutilizar ese diseño. De paso, cerrar SEC-14 (enumeración de emails por tiempo de respuesta), que está en la misma función.

## Contexto mínimo (leer solo esto)

- `docs/architecture/security.md` filas SEC-02, SEC-06 (deuda de `X-Forwarded-For` con `TALLER_TRUSTED_PROXIES=private_ranges` y `TRUST_PROXY`) y SEC-14.
- `apps/backend/src/auth/auth.controller.ts:30-32` — login; `auth.service.ts:33-38` — sin bcrypt si el email no existe (SEC-14).
- Referencia de la plataforma: `apps/platform-api/src/auth/rate-limit.guard.ts`, `auth.service.ts` y `lib/lockout.spec.ts`.
- Limitadores existentes en la app: `apps/backend/src/assistant/assistant-rate-limiter.service.ts` y `src/settings/lib/rate-limiters.ts` (`PublicPwaRateLimiter`, por IP y en memoria).
- `docs/architecture/deployment-models.md`: SaaS y dedicadas en LAN (con y sin proxy del cliente).

## Requisitos / criterios de aceptación

- [ ] **Por cuenta**: tras N fallos seguidos para un email (existente o no), bloqueo con espera creciente; un login correcto reinicia el contador. Respuesta idéntica para cuenta bloqueada, contraseña mala y email inexistente (sin enumerar), con `Retry-After`.
- [ ] **Por IP**: tope de intentos por ventana por IP real del cliente, respetando `trust proxy`. Documentar el riesgo de `X-Forwarded-For` falseable en `external` con rangos privados (deuda de SEC-06) y decidir con el usuario si se exige `TALLER_TRUSTED_PROXIES` concreto cuando el límite por IP está activo.
- [ ] **SEC-14**: `bcrypt.compare` contra un hash falso cuando el email no existe, para igualar tiempos (como la plataforma).
- [ ] El contador sobrevive a un reinicio del backend si se guarda en BD (decidir; ver Decisiones abiertas). Si es en BD: migración aditiva, consultas sin `tenantId` justificadas (el login es previo al tenant) y limpieza periódica.
- [ ] Frontend: el login muestra «Demasiados intentos. Prueba de nuevo en N minutos» con el `Retry-After`; sin revelar si la cuenta existe.
- [ ] Logs: aviso con email enmascarado e IP al bloquear; nunca la contraseña.
- [ ] Tests: bloqueo por cuenta, por IP, reinicio tras éxito, respuesta idéntica en los tres casos, IP real detrás de proxy de confianza y falseada desde fuera. Test que reproduce la fuerza bruta (regla 8).
- [ ] Docs: SEC-02 y SEC-14 cerrados en `security.md`; variables nuevas (si las hay) en `.env.prod.example` y `deployment-vps.md`; decisiones en `LOG.md`.
- [ ] Changelog (Seguridad): «Tras varios intentos fallidos de inicio de sesión, la cuenta y el equipo esperan unos minutos antes de volver a intentarlo.»

## Fuera de alcance

- 2FA y recuperación de contraseña.
- Rate limit global de la API.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Contador en memoria (como la plataforma y los limitadores de E-04, se pierde al reiniciar) o en BD (sobrevive y vale con varias réplicas).
- Umbrales: p. ej. 5 fallos por cuenta → 1 min, doblando hasta 15 min; 20 por IP cada 15 min.
- ¿Un ADMIN puede desbloquear una cuenta desde Usuarios?

## Plan sugerido por agente

1. **security**: revisar el diseño de la plataforma y proponer umbrales y la fuente de la IP por modo de despliegue.
2. **backend**: limitador, SEC-14 y tests.
3. **frontend**: mensaje en el login.
4. **qa**: pruebas de fuerza bruta e IP detrás del proxy.
5. **security**: revisión final.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Manual (docker-compose up): 6 logins malos seguidos con el mismo email → 429 con Retry-After; el correcto también espera
```
