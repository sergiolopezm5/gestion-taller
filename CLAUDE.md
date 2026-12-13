# CLAUDE.md

Gestión Taller: SaaS **multi-tenant** de gestión de talleres mecánicos. Monorepo pnpm sin `package.json` raíz: `apps/backend` (NestJS 10 + Prisma 5 + PostgreSQL) y `apps/frontend` (React 19 + Vite + TanStack Query + Tailwind/Radix). La interfaz está en español. En producción en un taller real.

## Documentación: léela antes que el código

`docs/README.md` indica **qué leer según la tarea**. Lo esencial:
- Estado y siguiente paso: `docs/STATUS.md` · Tareas: `docs/work/INDEX.md`
- Endpoints, modelos y rutas (generados, siempre al día): `docs/_generated/`
- Normas: `docs/architecture/{backend,frontend,design-system,security,testing}.md`
- Producto: `docs/product/{scope,features,roadmap,glossary}.md`

No explores el repo entero si un doc responde. Si un doc contradice al código, manda el código y corrige el doc en la misma tarea.

## Reglas críticas (siempre)

1. **Tenant**: `tenantId` solo del JWT (`@TenantId()`), en **toda** query Prisma. Todo id que llegue del cliente se verifica contra el tenant. Ver `docs/architecture/security.md`.
2. **AuthZ**: `@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` + `@Roles()` explícito. `RolesGuard` deja pasar si no hay `@Roles`. Roles: SUPERADMIN (implica ADMIN), ADMIN, RECEPTIONIST, ADMINISTRATION, MECHANIC.
3. **Validación**: DTO con class-validator + `ValidationPipe({ transform: true, whitelist: true })`. No hay pipe global.
4. **UI**: solo tokens semánticos y componentes compartidos (`docs/architecture/design-system.md`). Nada de colores de paleta, hex, `text-[Npx]` ni elementos nativos si hay primitiva.
5. **Datos front**: claves de `shared/api/query-keys.ts`, peticiones vía `httpRequest()`.
6. **Prisma**: migraciones aditivas y `prisma generate` después. Producción aplica `migrate deploy` al desplegar.
7. Tras tocar controllers, el schema o `router.tsx`: `node scripts/docs/generate.mjs`.
8. Bug corregido = test que lo reproduce.
9. **Ramas** (`docs/git-workflow.md`): una rama por tarea (`feat|fix|hotfix|docs|chore/T-NNNN-slug`) desde `dev` (hotfix desde `main`). `main` solo para releases. Commits, merges y tags solo con el OK del usuario (aprobar la tarea al final de `/ejecutar` cuenta como OK para lo que se le describió); nunca push.
10. **SaaS y dedicado** (`docs/architecture/deployment-models.md`): un solo código para la nube multi-tenant y para instalaciones de clientes. Sin dominios ni URLs en el código, todo por entorno o flags, y las integraciones externas son opcionales.
11. **Plataforma aparte** (ADR 0003): la app del taller no tiene usuarios de plataforma. SUPERADMIN es el usuario principal de cada taller y está limitado a su tenant. La gestión de clientes y las actualizaciones viven en `apps/platform-*`, con su BD propia.
12. **Trazabilidad**: toda decisión que condicione trabajo futuro va a `docs/decisions/LOG.md` (`D-NNN`, con su porqué) y todo cambio entregado a `CHANGELOG.md`, en "Sin publicar".

## Comandos

- Backend (`apps/backend`): `pnpm start:dev` · `pnpm lint` (solo comprueba; `pnpm lint:fix` arregla y formatea) · `pnpm build` · `pnpm test` · `pnpm exec prisma migrate dev --name x` · `pnpm exec prisma generate`
- Frontend (`apps/frontend`): `pnpm dev` · `pnpm lint` · `pnpm build` (este es el type-check)
- Docs: `node scripts/docs/generate.mjs [--check]` · Todo junto: `docker-compose up`

## Trabajo multiagente

- `/nuevo-prompt <petición>` → prepara `docs/work/<fase>/T-NNNN-*/prompt.md` con el modelo, el esfuerzo y el modo. Si la petición es grande, la divide en una épica `E-NN` con varias tareas.
- `/ejecutar T-NNNN` → la sesión principal orquesta: planifica, delega, prueba y pregunta si está lista. Con tu aprobación, la cierra: log, decisiones, changelog, commit y merge.
- `/cerrar-tarea T-NNNN` → el mismo cierre, a mano; útil si la conversación se cortó.
- `/release-check` → gate antes de publicar.
- Agentes (`.claude/agents/`): `backend`, `frontend`, `qa`, `security` (solo lectura), `feature-analyst` (evalúa ideas), `docs-keeper` (estado y docs, barato).
- Una conversación = una tarea. El `log.md` de la tarea es la memoria entre sesiones.

Por qué funciona así: `docs/decisions/0001-sistema-multiagente.md`.
