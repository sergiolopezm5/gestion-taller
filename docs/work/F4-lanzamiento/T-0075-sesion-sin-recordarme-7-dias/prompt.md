---
id: T-0075
titulo: Sesión sin «Recordarme» de 7 días y cierre a los 15 min en la PWA de iOS
fase: F4-lanzamiento
tipo: bug
feature: F-AUTH
prioridad: P1
estado: preparado
creado: 2026-12-14
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: fix/T-0075-sesion-sin-recordarme-7-dias
depende_de: []
---

# T-0075 · Sesión sin «Recordarme» de 7 días y cierre a los 15 min en la PWA de iOS

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo (rama desde `dev`) y escribe `/ejecutar T-0075`.
¿Por qué esta configuración? Toca auth y la cookie de sesión (seguridad), y una parte tiene causa sin confirmar en iOS.

## Objetivo

Reportado en v0.6.1: con «Recordarme» desmarcado, la sesión se cierra a los ~15 min, que es lo que dura el token de acceso. El objetivo de v0.6.0 (T-0064) era justo que la sesión durase más. El cliente usa la **PWA instalada en iPhone**.

Resultado esperado:
1. Sin «Recordarme», la sesión dura **7 días de inactividad** (D-427) con una cookie **persistente** (`Max-Age`), que sobrevive a cerrar el navegador o la app.
2. «Recordarme» sigue en 30 días y la app instalada en 90.
3. En la PWA de iOS no se vuelve a pedir el login a los 15 minutos.

## Diagnóstico (lo que se sabe)

- **Duración:** el backend usa `SESSION_IDLE_TTL` = 12 h sin «Recordarme» (`apps/backend/src/auth/session-config.ts:65`).
- **Cookie:** sin «Recordarme» ni `isApp`, la cookie `gt_refresh` va **sin `Max-Age`** (`auth-sessions.service.ts:351-365`, `persistent = rememberMe || isApp`). Es una cookie de sesión, y los navegadores del móvil la tiran cuando el sistema cierra el navegador en segundo plano. Al volver, el token de 15 min ya ha caducado y sin la cookie no se puede renovar, así que la app lleva al login.
- **Lo que no cuadra en la PWA de iOS:** el login manda `isApp: isAppMode()` (`apps/frontend/src/features/auth/components/login-form.tsx:52`). Con `isApp` el servidor da **90 días y cookie persistente aunque «Recordarme» esté desmarcado** (`auth-sessions.service.ts:335-338`). Si en la PWA se cierra a los 15 min, hay otra causa. Hipótesis:
  - **H1:** `isAppMode()` (`apps/frontend/src/shared/pwa/display-mode.ts:12-16`) da `false` en esa PWA (por ejemplo, si se hizo login en Safari antes de instalarla, o porque `navigator.standalone` y `display-mode` fallan). La sesión queda con `isApp=false` y cookie de sesión.
  - **H2:** detección de reutilización. iOS suspende la PWA con un `POST /auth/refresh` en vuelo y la respuesta con la cookie nueva se pierde. Al volver, pasados más de 10 s, se presenta el refresh viejo, se revoca la familia y llega un 401 (`auth-sessions.service.ts:148-152, 267-291`, `warn` en `:171` y `:289`). El disparador es `visibilitychange` (`apps/frontend/src/features/auth/model/auth-store.tsx:107-116`) o el polling del fichaje activo.
  - **H3:** el VPS tiene `SESSION_IDLE_TTL` o `JWT_EXPIRES_IN` con otro valor en `.env.prod`.

### Paso 0: comprobación en producción (la hace el usuario; el orquestador le da los comandos)

```sql
-- Últimas sesiones del taller: ¿isApp en iPhone?, ¿familias revocadas?
SELECT "userAgent", "rememberMe", "isApp", "createdAt", "lastUsedAt", "expiresAt", "rotatedAt", "graceUsedAt", "revokedAt"
FROM "AuthSession" ORDER BY "createdAt" DESC LIMIT 40;
```
- Logs del backend: `docker compose logs backend | grep -i "refresh"`. Buscar el aviso de refresh reutilizado o usuario no válido.
- `grep -E "SESSION_|JWT_EXPIRES" .env.prod`.

Con eso se confirma H1, H2 o H3. Si el usuario no puede sacarlo, se arreglan las tres de forma defensiva (ver criterios) y se anota en el log.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0010-sesion-refresh-rotativo.md` (ADR de la sesión) y `docs/architecture/security.md:26`.
- `apps/backend/src/auth/session-config.ts:58-72` (por defecto y validación).
- `apps/backend/src/auth/auth-sessions.service.ts:62-96` (`issue`), `:148-152, 229-291` (gracia y reutilización), `:335-365` (`ttlMs`, `slideExpiry`, `result`).
- `apps/backend/src/auth/session-cookie.ts:42-52` (`buildRefreshCookie`).
- `apps/frontend/src/features/auth/model/auth-store.tsx:68-116` (arranque, `visibilitychange`).
- `apps/frontend/src/shared/api/session-refresh.ts` y `http-client.ts:60-90` (single-flight, Web Locks, solo el 401 del refresh cierra la sesión, D-399).
- `docker-compose.yml:25-34`, `docker-compose.prod.yml:5-16`, `docker-compose.instance.yml:9-20` y `docs/deployment-vps.md:132` (valores y documentación de `SESSION_*`).

## Requisitos / criterios de aceptación

- [ ] `SESSION_IDLE_TTL` pasa de 12 h a **7 días** por defecto en el código, los tres compose y `deployment-vps.md`.
- [ ] Sin «Recordarme», la cookie lleva `Max-Age` con lo que quede de la inactividad (se desliza en cada renovación). Desaparece la cookie de sesión. Se actualizan el comentario de `session-config.ts`, la documentación de la tabla y la ADR 0010 (nota «modificado por D-427»).
- [ ] «Recordarme» (30 d), app (90 d) y el tope absoluto (365 d) no cambian.
- [ ] **H1:** la sesión se marca como app si la PWA lo detecta en cualquier momento, no solo al hacer login. Por ejemplo, el arranque y el refresh mandan `isApp` y el servidor puede **subir** una familia a `isApp` (nunca bajarla). Se puede descartar si el paso 0 lo hace innecesario, justificándolo en el log. Si se hace, `security` revisa que `isApp` declarado por el cliente no amplía nada más allá de lo que ya permite el login (D-360).
- [ ] **H2:** se revisa si la gracia de 10 s es corta para la suspensión de iOS. Si el paso 0 muestra familias revocadas por reutilización en iPhone, se propone y se aplica un ajuste acotado, por ejemplo una gracia mayor solo cuando el sucesor no se ha usado nunca. Requiere el visto bueno de `security`, y la decisión va al log con su porqué.
- [ ] Sesiones ya abiertas: las familias existentes sin «Recordarme» toman el nuevo plazo en su próxima renovación y la cookie pasa a persistente sin pedir login. Se verifica con un test.
- [ ] Tests (regla 8):
  - backend: `rememberMe=false, isApp=false` → `expiresAt ≈ now + 7d` y `Set-Cookie` con `Max-Age`;
  - la renovación desliza el plazo y respeta el tope absoluto;
  - `session-config.spec.ts`: valor por defecto de 7 d;
  - si se hace H1: subir a `isApp` y no bajar nunca;
  - si se hace H2: casos de gracia.
- [ ] Docs: `docs/architecture/security.md:26` (duraciones), `docs/deployment-vps.md:132`, ADR 0010 y `docs/product/features.md` (F-AUTH).
- [ ] Changelog (Correcciones): «La sesión ya no se cierra a los pocos minutos: sin "Recordarme" dura una semana sin usar la app, también si cierras el navegador; en la app instalada del iPhone se mantiene abierta.»

## Fuera de alcance

- Volver a entrar desde un modal sin salir de la pantalla (va en la épica E-09, más adelante).
- Cambiar la duración del token de acceso (15 min) o el diseño del refresh rotativo.
- Un botón «cerrar sesión en todos los dispositivos» (descartado, D-394).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Solo si el paso 0 confirma H2: cuánto se amplía la gracia y en qué condiciones (propuesta de `security`).

## Plan sugerido por agente

1. **Orquestador**: pasar los comandos del paso 0 al usuario y esperar el resultado (o seguir de forma defensiva si no lo tiene).
2. **backend**: 7 días por defecto, cookie persistente, subida a `isApp` (H1) y, si toca, la gracia (H2); compose y docs de despliegue.
3. **frontend**: mandar `isApp` en el arranque y en el refresh si se hace H1. Nada más.
4. **qa**: los tests de arriba y la suite de `auth`.
5. **security**: revisar `isApp` declarado por el cliente, la gracia y la cookie persistente en equipos compartidos. Esto último queda aceptado por el usuario (D-427): «Cerrar sesión» sigue revocando en el servidor.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test -- auth
cd ../frontend && pnpm lint && pnpm build && pnpm test -- auth shared/api
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local (borrando la ejecución anterior): login sin «Recordarme» → DevTools > Application > Cookies: gt_refresh con Expires a 7 días
# Cerrar el navegador por completo y volver a abrir → sigue dentro
# iPhone con la PWA tras desplegar: entrar, salir de la app 30 min y volver → sigue dentro; repetir con la app cerrada desde el multitarea
```
