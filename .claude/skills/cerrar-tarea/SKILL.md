---
name: cerrar-tarea
description: Cierra una tarea T-NNNN. Registra lo hecho en su log.md, las decisiones en decisions/LOG.md y la línea del CHANGELOG, actualiza INDEX, STATUS, features y security, regenera la documentación derivada, hace el commit y el merge. Normalmente lo ejecuta /ejecutar tras la aprobación del usuario; a mano sirve para cerrar una tarea cuya conversación se cortó.
argument-hint: T-NNNN [hecho|parcial|bloqueado|descartado]
disable-model-invocation: true
---

Cerrar: $ARGUMENTS (estado por defecto: `hecho`).

**Confirmaciones.** Si vienes de `/ejecutar` con la aprobación del usuario, el commit y el merge ya están confirmados (no preguntes otra vez). Si te han invocado a mano, pide confirmación antes del commit (paso 5) y antes del merge (paso 6).

1. Prepara un resumen de la tarea desde esta conversación (≤25 líneas). Si no hay trabajo de esta tarea en la conversación, sácalo de `git diff`/`git log` y dilo. Incluye:
   - Ficheros cambiados y motivo.
   - Verificación con los resultados reales.
   - Pendientes y riesgos.
   - Modelo y esfuerzo usados.
   - **Decisiones**: cada una con área, qué y por qué.
   - **Changelog**: sección (Novedades, Mejoras, Correcciones, Seguridad o Interno) y el texto para el usuario del taller.
2. Lanza el agente `docs-keeper` con ese resumen, el ID y el estado. Él actualiza el log, `decisions/LOG.md`, `CHANGELOG.md`, INDEX (y la épica), STATUS, features, security y design-system si procede, y regenera `docs/_generated`.
3. Si hubo una decisión arquitectónica (librería nueva, patrón nuevo o cambio de convención), crea un ADR en `docs/decisions/NNNN-slug.md` con `docs/templates/adr.md` y enlázalo desde la línea D-NNN. Si una regla nueva debe aplicarse siempre, añade una línea a `CLAUDE.md` o al doc de `architecture/` que corresponda.
4. Comprueba `node scripts/docs/generate.mjs --check`.
5. **Commit** en la rama de la tarea (nunca directamente en `main` ni en `dev`):
   - Mensaje convencional y en español, que mencione T-NNNN.
   - Usa `git add <rutas>` con los ficheros de esta tarea, nunca `git add -A`: puede haber prompts de otras tareas sin commitear.
   - Enseña antes la rama, el `git status --short` y el mensaje.
6. **Merge** (`docs/git-workflow.md`), nunca push:
   - `feat/`, `fix/`, `docs/` y `chore/` → `git checkout dev && git merge --no-ff <rama>`.
   - `hotfix/` → merge `--no-ff` a `main`, tag de patch, y después merge a `dev`. El tag se añade a la sección del `CHANGELOG.md`: `## vX.Y.Z · fecha`.
   - Borra la rama local tras el merge. Deja la carpeta en `dev`.
   - Si hay conflictos o los tests fallan tras el merge, para y pregunta.
7. Recuerda al usuario que la siguiente tarea va en una conversación nueva, e indica cuál es según `STATUS.md` o la épica.
