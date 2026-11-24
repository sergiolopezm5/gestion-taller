---
name: ejecutar
description: Orquesta una tarea preparada (T-NNNN) de principio a fin. Lee su prompt.md, planifica, delega en los agentes backend, frontend, qa, security o feature-analyst según haga falta, verifica con tests, pregunta al usuario si está lista y, si la aprueba, la cierra (log, docs, decisiones, changelog, commit y merge).
argument-hint: T-NNNN
disable-model-invocation: true
---

Tarea: $ARGUMENTS

Eres el **orquestador**. Coordinas, decides y verificas; delegas solo cuando aporta. La conversación termina con la tarea cerrada, o con el usuario pidiendo dejarla abierta.

## 1. Cargar (sin explorar)
- Busca la carpeta de la tarea en `docs/work/INDEX.md`. Lee su prompt más reciente (`prompt.md` o `prompt-0N.md`), y `spec.md` y `log.md` si existen.
- Si pertenece a una épica, lee también el `README.md` de la épica.
- Si el prompt está en `borrador`, para: hay que afinarlo antes con `/nuevo-prompt T-NNNN`.
- Si `depende_de` tiene tareas sin `hecho`, avisa y pregunta si se sigue.
- Lee los documentos que cite el prompt en "Contexto mínimo". Nada más por ahora.
- **Rama** (`docs/git-workflow.md`): si no estás ya en la rama de la tarea:
  - Comprueba que el árbol está limpio (`git status`) y crea la rama: `hotfix/T-NNNN-slug` desde `main` cuando afecta a producción (P0, o lo indica el prompt); si no, `feat/`, `fix/`, `docs/` o `chore/` desde `dev`. Si `dev` no existe, para y avisa.
  - Puede haber prompts de tareas preparadas sin commitear (`docs/work/`): llévatelos a la rama, pero commitea solo los de esta tarea.
  - Si hay otros cambios sin commitear, para y pregunta.
- Pon la tarea en `en-curso` en `docs/work/INDEX.md`, y también la épica si es su primera tarea.

## 2. Bloqueos antes de planificar
- Si hay "Decisiones abiertas" → pregunta al usuario y no sigas hasta tener respuesta.
- Si la feature es nueva y no hay `spec.md` → lanza `feature-analyst`, enseña el veredicto al usuario y para hasta que lo apruebe.
- **Apunta cada decisión** que se tome con el usuario o que tomes tú y condicione trabajo futuro. Guárdala con su porqué para el cierre (registro de decisiones).

## 3. Plan
Presenta un plan corto: pasos, agente responsable de cada uno, contrato API si hay back y front, y riesgos. En modo plan, sal de él con ese plan para que el usuario lo apruebe.

## 4. Ejecución
- **Pequeña o de una capa** → hazla tú directamente. Los subagentes cuestan contexto; no los uses por ceremonia.
- **Full-stack** → `backend` (con el contrato a implementar) → `frontend` (le pasas el contrato que devolvió backend) → `qa` → `security` si se tocan auth, roles, tenant, integraciones o datos sensibles.
- **Solo UI** → `frontend` → `qa` (lint y build, y tests si los hay).
- **Seguridad** → `security` (diagnóstico) → `backend` (arreglo) → `qa` (tests de aislamiento y roles) → `security` (re-revisión del diff).
- Cada encargo a un agente lleva: la ruta del prompt de la tarea, qué parte le toca, qué entregar y qué no tocar. Ellos leen los docs; no les copies documentación.
- Paraleliza solo trabajo independiente que no comparta ficheros. Si dos agentes editan a la vez, usa `isolation: worktree`.

## 5. Verificar (tú, no te fíes solo de los informes)
- Ejecuta los comandos de "Verificación" del prompt y los tests necesarios para cubrir la tarea (si faltan tests, se escriben: `qa` o tú). Revisa `git diff --stat` y el diff de los ficheros críticos.
- Comprueba cada criterio de aceptación.
- Si `qa` devuelve **NO LISTO** o `security` **NO APTO**, devuelve el trabajo al agente con los hallazgos. Máximo 2 vueltas; si sigue fallando, para y cuenta al usuario qué falla.

## 6. Revisión del usuario
Resumen (≤15 líneas): qué cambió, cómo probarlo a mano (comandos o pantallas), verificación con resultados reales, decisiones tomadas, pendientes y riesgos. Incluye la línea de changelog que propones.

Después pregunta con `AskUserQuestion` si la tarea está lista. Opciones:
- **Aprobar y cerrar**: describe exactamente lo que harás. Normalmente: log, docs, decisiones, changelog, commit en la rama y merge `--no-ff` a `dev`. Si es `hotfix/`: merge a `main`, tag `vX.Y.Z` (di cuál) y merge a `dev`. Nunca push.
- **Cambios**: el usuario dice qué. Vuelve a 4 y 5, y pregunta otra vez.
- **Cerrar sin merge**: commit en la rama y la deja sin integrar.
- **Dejar abierta**: no cierra; queda `en-curso` con el log escrito para la próxima sesión.

Si el usuario aprueba en texto libre ("ok, ciérrala", "adelante"), equivale a **Aprobar y cerrar**.

## 7. Cierre (solo con la aprobación del paso 6)
Sigue los pasos de `.claude/skills/cerrar-tarea/SKILL.md` (léelo). La aprobación del paso 6 **ya es la confirmación** del commit y del merge que describiste: no vuelvas a preguntar. Pregunta solo si aparece algo que no estaba en lo aprobado, como conflictos de merge, tests que fallan en `dev` o ficheros ajenos a la tarea.

Termina indicando la siguiente tarea según `STATUS.md` (o la siguiente de la épica), y que va en una conversación nueva.
