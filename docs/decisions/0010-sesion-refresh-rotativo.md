# 0010 · Sesión con token de acceso en memoria y refresh rotativo en cookie

**Fecha:** 2026-12-13 · **Estado:** aceptada (T-0064, épica E-07; D-359, D-360)

## Contexto
- La sesión era un único JWT de 1 día guardado en localStorage y sin refresh. Había que volver a entrar a menudo, sobre todo en la PWA instalada, y el token quedaba expuesto a cualquier XSS durante todo un día.
- T-0046 añadió la revalidación del JWT contra la BD en cada petición (`tokenVersion`, SEC-05). T-0056 añadió el flujo de sesión caducada: 401 → login con aviso.
- Hay instalaciones por HTTP (`TALLER_TLS_MODE=off`, el valor por defecto), dedicadas en LAN y el SaaS. Todas usan el mismo código, sin dominios (regla 10). La API está detrás de Caddy en `/api`, con el prefijo quitado (`handle_path`).

## Decisión
1. **Token de acceso**: JWT de `JWT_EXPIRES_IN`, 15 min por defecto, que **solo vive en la memoria de la pestaña**. Al recargar o abrir otra pestaña, se renueva con la cookie.
2. **Refresh opaco**: 256 bits (`randomBytes(32)`, base64url).
   - Va en la cookie `gt_refresh`: `HttpOnly; SameSite=Strict; Path=SESSION_COOKIE_PATH` (`/auth` en desarrollo, `/api/auth` detrás del proxy), sin `Domain`.
   - `Secure` según `SESSION_COOKIE_SECURE=auto|true|false`. En `auto`, solo si la petición llegó por HTTPS.
   - No lleva prefijo `__Host-`, porque exige `Path=/` y HTTPS.
   - En la BD se guarda solo su sha256, en `AuthSession`.
3. **Un solo uso, con rotación atómica y familias**:
   - Cada `POST /auth/refresh` consume el token y crea su sucesor en la misma familia.
   - Presentar un token ya rotado, o uno revocado, **revoca la familia** (detección de robo).
   - **Gracia de 10 s**, para una respuesta perdida o un F5 con la renovación en vuelo: el token padre se acepta una sola vez, con el mismo user-agent y si su sucesor no se ha usado. Entonces se reemite el sucesor.
     > **Modificado por D-435 (T-0075):** la gracia pasa a 24 h, con las mismas condiciones, para cubrir la PWA de iOS suspendida con la renovación en vuelo.
4. **Duraciones**, renovadas con cada uso y todas por entorno (D-360):
   - 12 h de inactividad con cookie de sesión, sin «Recordarme»;
     > **Modificado por D-427 (T-0075):** 7 días de inactividad con cookie persistente (`Max-Age`); ya no hay cookies de sesión.
   - 30 d con «Recordarme»;
   - 90 d en la PWA instalada, donde la casilla viene marcada;
     > **Ampliado por D-436 (T-0075):** el refresh también puede declarar `isApp` y sube la familia a app (nunca la baja).
   - tope absoluto de 365 d.
5. **Revalidación en cada refresh**: el usuario existe, el tenant coincide y la `tokenVersion` es la misma. El rol y el tenant del JWT nuevo salen de la BD. El logout revoca la familia; cambiar el rol o borrar el usuario corta la renovación.
6. **CSRF en refresh y logout**, además de SameSite:
   - cabecera obligatoria `X-Requested-With: gestion-taller`;
   - `Origin` estricto: de la lista `CORS_ALLOWED_ORIGINS` o del mismo host;
   - CORS con credenciales solo para los orígenes de la lista explícita, nunca para la regla de redes privadas.
7. **Límite** de 60 peticiones por minuto y por IP en refresh y logout, en memoria.
8. **Frontend**:
   - ante un 401, una sola renovación en vuelo (y Web Locks entre pestañas), y la petición se reintenta una vez;
   - se cierra la sesión solo si el refresh da 401: con 429, 5xx o un error de red no;
   - el logout entre pestañas se avisa por `BroadcastChannel`, que nunca lleva el token.

## Consecuencias
- Un XSS ya no se lleva una credencial duradera, pero sigue pudiendo actuar mientras está activo. La defensa de fondo es la CSP (SEC-06).
- El logout y el cambio de rol se aplican en el servidor. Un token de acceso ya emitido dura como mucho 15 min, aunque `jwt.strategy` lo corta antes si cambia la `tokenVersion`.
- Cada dispositivo vuelve a entrar **una vez** tras desplegar, porque el token heredado de localStorage se descarta.
- Con TLS desactivado, la cookie de larga duración viaja en claro por la LAN. Es un riesgo aceptado y documentado en `security.md`; se recomienda `internal` o `auto`, y `SESSION_COOKIE_SECURE=true` en el SaaS y en `external`.
- El límite en memoria se pierde al reiniciar, como el resto de los limitadores. El límite del login es T-0042.
- Si `SESSION_COOKIE_PATH` no coincide con la ruta que ve el navegador, todo el mundo sale al recargar. Por eso se valida al arrancar y se escribe en el log.
- Las tablas `AuthSession` crecen con cada rotación. Un cron diario borra lo caducado o revocado hace más de 7 días.
