# T-0034 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-05 · iteración 1 · opus/medium (plan)

**Resultado:** hecho — diseño de la PWA por taller aceptado (ADR 0008); sin código.

**Cambios**
- `docs/work/F5-features/E-04-pwa-por-taller/spec.md` — diseño completo (§1–§13) con criterios de aceptación de T-0035 a T-0039 y tabla de decisiones D-246 a D-270.
- `docs/decisions/0008-pwa-por-taller.md` — ADR nuevo, estado `aceptada`.
- `docs/decisions/LOG.md` — D-242 a D-270.
- `docs/architecture/security.md` — SEC-36 a SEC-43, nota en SEC-10 y «Excepciones acotadas» al invariante de tenant (`PushSubscription.endpoint`, D-270).
- `docs/product/features.md` — fila F-PWA.
- `docs/product/roadmap.md` — E-04 en F5 (tras E-02; E-03 no tiene línea en el roadmap).
- `docs/work/F5-features/E-04-pwa-por-taller/README.md` — preguntas resueltas, T-0034 hecho, T-0035 y T-0037 «lista para afinar».
- `CHANGELOG.md` — línea en «Sin publicar > Interno» (escrita antes del cierre).

**Decisiones**
- Manifiesto dinámico por taller con clave pública de 24 caracteres en ruta pública, sin subdominios — el navegador lo pide sin JWT (D-237, D-247, D-249).
- Logo en BD, re-codificado con `sharp`; solo PNG, JPEG y WebP, nunca SVG (D-246, D-252, D-268).
- Push con `web-push` y VAPID por entorno, opcional; lista blanca de hosts push contra SSRF (D-257, D-259).
- Excepción acotada al invariante de tenant en el upsert de `PushSubscription.endpoint` (D-270).
- Cámara: solo se habilita (D-240). Alerta de tiempo en estado solo con el taller abierto (D-267).

**Verificación**
- `spec.md` y ADR 0008 existen; `grep F-PWA features.md` y `grep SEC-36 security.md` encuentran las filas.
- Revisión de `security`: APTO CON CAMBIOS, sin P0 ni P1; 4 P2 y 6 P3 incorporados.
- `node scripts/docs/generate.mjs --check` → docs/_generated al día.
- `git diff dev -- apps/` vacío.

**Pendiente / riesgos**
- `GET /me` duplicado en `apps/backend/src/me.controller.ts` y `apps/backend/src/me/me.controller.ts` (uno sin `TenantGuard`). Anterior a E-04; corregir en otra tarea.
- SEC-02 (login sin rate limit, P0) sigue bloqueando el lanzamiento a clientes.
- T-0038: confirmar si `/schedule` acepta `?date=` (criterios de T-0038 en `spec.md` §10).
- T-0039: comprobar si Chrome Android genera WebAPK en una LAN sin salida (D-266).
- Sin commit ni merge: los hace el orquestador.
