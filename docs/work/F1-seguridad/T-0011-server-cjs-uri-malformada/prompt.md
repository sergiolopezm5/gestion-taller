---
id: T-0011
titulo: Que server.cjs no se caiga con una URI malformada (SEC-22) · hotfix
fase: F1-seguridad
tipo: security
feature: nueva
prioridad: P2
estado: preparado
creado: 2026-11-26
epica: —
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [qa]
rama: hotfix/T-0011-server-cjs-uri-malformada   # sale de main
depende_de: []
---

# T-0011 · Que server.cjs no se caiga con una URI malformada (SEC-22) · hotfix

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo y escribe `/ejecutar T-0011`.
¿Por qué esta configuración? Bug acotado, causa conocida, un solo fichero y un test de regresión. Sin plan ni subagentes salvo `qa` para el test. La rama sale de `main` (hotfix).

## Objetivo

Una petición sin autenticar como `GET /%E0%A4%A` hace que `decodeURIComponent` lance `URIError` dentro del manejador y **mata el proceso Node** del servidor estático del front: el taller se queda sin interfaz en producción hasta que Docker lo reinicia. Tiene que responder 400 y seguir vivo.

La corrección ya existe en la copia de la plataforma (`apps/platform-web/server.cjs`); hay que **portarla** a `apps/frontend/server.cjs`.

## Contexto mínimo (leer solo esto)

- `apps/frontend/server.cjs:37` — `decodeURIComponent` sin `try/catch` (el fallo)
- `apps/platform-web/server.cjs:37-66,92-98` — la versión corregida: `badRequest()`, `try/catch`, rechazo de `\0`, comprobación de que `targetPath` queda dentro de `dist`, `DIST_DIR` opcional y `require.main === module` con `module.exports = { server }`
- `apps/platform-web/server.test.ts` — test de regresión que sirve de modelo (levanta el servidor en un `dist` temporal)
- `apps/frontend/Dockerfile:21-24` — copia `server.cjs` y lo ejecuta con `node server.cjs` (tiene que seguir arrancando igual)
- `apps/frontend/package.json:7-12` — no hay script `test` ni runner en el front de taller
- `docs/architecture/security.md` — fila SEC-22 (pasar a cerrado)

## Requisitos / criterios de aceptación

- [ ] `GET /%E0%A4%A`, `GET /%` y `GET /%00` devuelven **400** y el proceso **sigue atendiendo** peticiones después
- [ ] `GET /..%2f..%2fetc/passwd` y `GET /%2e%2e/%2e%2e/etc/passwd` no salen de `dist` (400 o `index.html`, nunca contenido ajeno)
- [ ] Las rutas válidas se comportan igual que antes: un fichero existente se sirve con su `Content-Type`; una ruta de la SPA sin fichero devuelve `index.html`; un método distinto de GET/HEAD sin fichero devuelve 404 JSON
- [ ] `node server.cjs` arranca como hasta ahora (el `listen` solo se hace si es el módulo principal); `module.exports = { server }` para poder probarlo
- [ ] **Test de regresión** (el bug corregido lleva test): reproduce la URI malformada y comprueba 400 + que una segunda petición válida responde 200. Ver decisión abierta 1 sobre el runner
- [ ] `pnpm lint` y `pnpm build` del frontend sin errores nuevos
- [ ] Docs: `docs/architecture/security.md` SEC-22 → cerrado (T-0011)
- [ ] Changelog (sección Correcciones): "El taller ya no se queda sin pantalla si alguien abre una dirección mal formada"

## Fuera de alcance

- Cabeceras de seguridad y CSP del front del taller (SEC-06)
- Cualquier otro cambio en `apps/frontend` o en `apps/platform-web`
- Sustituir `server.cjs` por nginx u otro servidor
- Desplegar: el despliegue lo hace el usuario con su tag

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **Runner del test.** El front del taller no tiene runner. Por defecto: `node:test` incorporado en Node (sin dependencias nuevas), con `server.test.cjs` junto al servidor y script `"test": "node --test server.test.cjs"`. Alternativa: añadir Vitest como en la plataforma. Si la dependencia añade peso al `pnpm-lock.yaml` de un hotfix, preferir la opción por defecto

## Plan sugerido por agente

1. Sesión principal: portar los cambios de `apps/platform-web/server.cjs` a `apps/frontend/server.cjs`, sin copiar el nombre del log ("Platform web") y manteniendo el mensaje original del front
2. **qa**: test de regresión con un `dist` temporal (modelo: `apps/platform-web/server.test.ts`) y script `test`

## Verificación

```bash
cd apps/frontend && pnpm test && pnpm lint && pnpm build
# con el servidor arrancado a mano:
cd apps/frontend && PORT=8099 node server.cjs &
curl -s -o /dev/null -w "%{http_code}\n" "http://127.0.0.1:8099/%E0%A4%A"   # 400
curl -s -o /dev/null -w "%{http_code}\n" "http://127.0.0.1:8099/"           # 200 (sigue vivo)
kill %1
node scripts/docs/generate.mjs --check
```
