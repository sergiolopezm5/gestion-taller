# 0001 · Desarrollo multiagente con docs como contexto y tareas como unidad de trabajo

**Fecha:** 2026-11-23 · **Estado:** aceptada

## Contexto
Se quiere desarrollar con varios agentes de IA (backend, frontend, QA, seguridad, producto) reduciendo los tokens: que no inspeccionen todo el repo en cada sesión y que haya trazabilidad de prompts, estado y decisiones. Había un setup previo para Codex (`.codex/`, `.agents/`, `AGENTS.md`) con 7 roles en cadena fija.

## Decisión
- **El orquestador es la sesión principal** (skill `/ejecutar`), no un subagente. Ve todo el contexto, habla con el usuario y es quien decide cuándo delegar.
- **6 subagentes especializados** en `.claude/agents/`, cada uno con modelo y esfuerzo propios: los de ejecución en sonnet, los de juicio (security, feature-analyst) en opus y el mantenimiento de docs en haiku. Se omite la herramienta Agent para que no aniden delegaciones.
- **Delegación por necesidad, no por ceremonia**: una tarea pequeña la hace el orquestador. Los roles PO, arquitecto y UX del setup anterior se absorben: PO y arquitecto en `feature-analyst` y en el plan del orquestador, UX en `frontend` con el design-system como norma.
- **Docs en capas con fuente de verdad única**: `CLAUDE.md` corto y siempre cargado → `docs/README.md` (mapa por tarea) → docs de arquitectura y producto → `docs/_generated/` (derivado del código por script, nunca desfasado).
- **Tarea = carpeta** `docs/work/<fase>/T-NNNN-slug/` con `prompt.md` (lanzamiento: modelo, esfuerzo y modo), `spec.md` y `log.md`. `INDEX.md` es el registro y `STATUS.md` el estado global (≤60 líneas).
- El setup de Codex pasa a `legacy/codex-setup/`. `AGENTS.md` queda como puntero a esta estructura para que cualquier herramienta comparta los mismos docs.

## Consecuencias
- (+) Cada sesión arranca con ~100 líneas de contexto fijo y lee docs dirigidos en vez de código.
- (+) El histórico de prompts y logs permite retomar cualquier tarea sin el historial del chat.
- (+) Endpoints, modelos y rutas no se desfasan (`generate.mjs --check` se puede meter en CI).
- (−) Disciplina: hay que cerrar cada tarea con `/cerrar-tarea`, o STATUS y los logs se degradan.
- (−) Los docs de arquitectura se mantienen a mano y pueden desfasarse: el agente que lo detecte corrige la línea.

## Alternativas descartadas
- Orquestador como subagente: pierde la conversación con el usuario y duplica contexto.
- Cadena fija de 6 roles por tarea: multiplica tokens en tareas pequeñas.
- Documentar la API a mano (el `API_REFERENCE.md` de 1980 líneas): se desfasa y es caro de leer. Se conserva solo como referencia de payloads.
- Swagger/OpenAPI (`@nestjs/swagger`): sería mejor para los contratos, pero obliga a decorar 263 endpoints. Posible en F3.
