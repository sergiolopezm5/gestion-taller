---
name: release-check
description: Gate previo a publicar una versión a clientes. Ejecuta lint, build y tests de backend y frontend, comprueba la documentación derivada, revisa las migraciones, lanza una auditoría de seguridad del diff desde el último tag y prepara las novedades de la versión desde CHANGELOG.md. Devuelve el veredicto APTO o NO APTO.
argument-hint: [vX.Y.Z propuesto]
disable-model-invocation: true
model: sonnet
effort: medium
---

Versión propuesta: $ARGUMENTS

Sigue `docs/architecture/testing.md` §Gate de release. Ejecuta cada paso y anota el resultado real (no lo supongas):

0. Debe ejecutarse en `dev` con el árbol limpio (`git status`); si no, para y avisa.
1. `git describe --tags --abbrev=0 main` → último tag `L`. `git log --oneline L..HEAD` y `git diff --stat L..HEAD`.
2. Backend: `cd apps/backend && pnpm lint && pnpm build && pnpm test` (y `pnpm test:e2e` si existe una suite real).
3. Frontend: `cd apps/frontend && pnpm lint && pnpm build` (y `pnpm test` si existe).
4. `node scripts/docs/generate.mjs --check` y el diff de la sección "Resumen de flags" de `docs/_generated/api-endpoints.md` respecto a `L`: cada flag nuevo tiene que estar justificado.
5. Migraciones nuevas (`git diff --name-only L..HEAD -- apps/backend/prisma/migrations`): ¿son aditivas? ¿hay `DROP` o `ALTER ... TYPE`? Señala las que requieran probarse sobre una copia de producción.
6. Lanza el agente `security` sobre `git diff L..HEAD` (solo ficheros de `apps/`).
7. Compatibilidad con despliegues dedicados (`docs/architecture/deployment-models.md`): ¿hay URLs o dominios en el código? ¿Las variables de entorno nuevas están documentadas en `.env.prod.example`? ¿Las migraciones encadenan desde el último tag?
7b. **Dependencias y Node**:
   - `cd apps/backend && pnpm audit --prod`: cualquier aviso high o critical es bloqueante. `sharp` y `web-push` van fijados: si se suben, revisa SEC-36 y SEC-38.
   - Versión de Node de `apps/*/Dockerfile` y `docker/images/*.Dockerfile`: señala si alguna está fuera de soporte (SEC-45).
   - `grep -rn "NODE_TLS_REJECT_UNAUTHORIZED\|NODE_USE_ENV_PROXY\|use-env-proxy" docker-compose*.yml apps/*/Dockerfile docker/images .env*.example`: sin resultados. Y en `apps/backend/src/push/push-sender.service.ts` el envío sigue pasando `agent: PUSH_AGENT` (SEC-38, D-301).
8. Riesgos P0 y P1 abiertos en `docs/architecture/security.md`: enuméralos. Si alguno es P0, el veredicto es **NO APTO** salvo que el usuario lo acepte explícitamente.
9. **Changelog**: compara el bloque "Sin publicar" de `CHANGELOG.md` con `git log L..HEAD`.
   - Cada tarea mergeada tiene que tener su línea; señala las que falten.
   - Redacta las **Novedades** de la versión para los clientes: texto corto, sin jerga técnica y sin la sección Interno.

## Informe

Tabla `paso | resultado | detalle`, la lista de bloqueantes y el veredicto **APTO** o **NO APTO**. Si es APTO:
- El borrador de Novedades.
- La edición de `CHANGELOG.md` ("Sin publicar" → `## vX.Y.Z · fecha`). Con el OK del usuario, se commitea en `dev` como `chore(release): vX.Y.Z`.
- Los comandos exactos de la release (`git checkout main && git merge --no-ff dev && git tag vX.Y.Z`, push de la rama y del tag) y los de despliegue de `docs/deployment-vps.md` (backup previo incluido). No hagas merge a `main`, no crees el tag y no despliegues: eso lo hace el usuario o lo confirma explícitamente.

Después del APTO, el merge a `main` y el tag, la publicación se lanza con `gh workflow run release.yml --ref vX.Y.Z` (ver `docs/architecture/release-chain.md`).
