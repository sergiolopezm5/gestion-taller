# AGENTS.md

Las instrucciones de este repo, para cualquier agente (Claude Code, Codex…), están en **`CLAUDE.md`** y la documentación en **`docs/README.md`**. No se duplican aquí para que no se desincronicen.

Resumen mínimo: SaaS multi-tenant (NestJS + Prisma + React). `tenantId` solo del JWT y en toda query. Guards + `@Roles` en cada endpoint. UI solo con tokens semánticos y componentes compartidos. Las tareas viven en `docs/work/`.
