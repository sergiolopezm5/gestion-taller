---
id: T-0046
titulo: Revalidar y revocar el JWT (SEC-05)
fase: F4-lanzamiento
tipo: security
feature: F-AUTH
prioridad: P1
estado: preparado
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [security, backend, frontend, qa, security]
rama: feat/T-0046-revalidar-jwt
depende_de: [T-0041]
---

# T-0046 · Revalidar y revocar el JWT (SEC-05)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0046`.
¿Por qué esta configuración? Auth en cada petición: afecta al rendimiento y a todas las sesiones abiertas.

## Objetivo

`JwtStrategy.validate` devuelve lo que trae el token sin mirar la BD: un usuario borrado, desactivado o con el rol rebajado conserva su acceso y su rol hasta que el token caduca (`JWT_EXPIRES_IN=1d`). Hacer que esos cambios corten el acceso en segundos, sin pedir a todos que vuelvan a entrar.

## Contexto mínimo (leer solo esto)

- `docs/architecture/security.md` SEC-05.
- `apps/backend/src/auth/jwt.strategy.ts:23-31` — `validate` sin consulta.
- `apps/backend/src/users/users.service.ts` — borrar, desactivar y cambiar rol; `src/auth/auth.service.ts` — firma del token.
- Push (T-0037): al revocar, las suscripciones del usuario deberían dejar de recibir avisos.
- Frontend: manejo del 401 (vuelta al login) en `shared/api`.

## Requisitos / criterios de aceptación

- [ ] El token lleva una versión de sesión (p. ej. `User.tokenVersion`, migración aditiva) que sube al borrar, desactivar, cambiar rol o contraseña; `validate` la compara con la BD (o una caché corta, decidir) junto con `tenantId` y el rol actual.
- [ ] El rol de `request.user` es el de la BD, no el del token.
- [ ] Usuario borrado o desactivado: 401 en la siguiente petición; sus suscripciones push se borran o dejan de usarse.
- [ ] «Cerrar sesión en todos los dispositivos» en la ficha del usuario para ADMIN (si se aprueba; ver Decisiones abiertas).
- [ ] Coste por petición medido (una consulta por PK o caché); anotarlo en el log.
- [ ] Tests: degradar rol → el siguiente request ya tiene el rol nuevo; borrar → 401; token con versión vieja → 401; tenant del token distinto al de la BD → 401. Test que reproduce SEC-05 (regla 8).
- [ ] Docs: SEC-05 cerrado; decisión en `LOG.md`.
- [ ] Changelog (Seguridad): «Al quitar o cambiar el acceso de un usuario, el cambio se aplica al momento en todos sus dispositivos.»

## Fuera de alcance

- Refresh tokens o cambiar la duración del token.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Consulta a BD en cada petición o caché en memoria de N segundos (más barata, con N segundos de retraso).
- ¿Botón «Cerrar sesión en todos los dispositivos» para ADMIN?

## Plan sugerido por agente

1. **security**: diseño (versión, caché, casos).
2. **backend**: migración, estrategia y servicios de usuarios.
3. **frontend**: botón (si se aprueba) y manejo del 401.
4. **qa**: tests.
5. **security**: revisión final.

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
```
