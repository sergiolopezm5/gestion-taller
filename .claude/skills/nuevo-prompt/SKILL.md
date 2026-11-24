---
name: nuevo-prompt
description: Convierte una petición (feature, bug, refactor, UI, seguridad, tests, docs) en uno o varios prompts de tarea listos para lanzar en docs/work/<fase>/..., con el modelo, el esfuerzo, el modo y los agentes recomendados. Si la petición es grande o tiene varias partes relacionadas, la divide en una épica con tareas ordenadas. Anota las decisiones tomadas. No implementa nada.
argument-hint: <descripción de lo que quieres> | T-NNNN <nueva iteración o afinar borrador>
disable-model-invocation: true
model: sonnet
effort: medium
---

Petición del usuario: $ARGUMENTS

Tu trabajo es **preparar** el trabajo, no ejecutarlo. Solo modificas `docs/work/`, `docs/decisions/LOG.md` y `docs/STATUS.md`.

## Pasos

1. **Lee lo mínimo**: `docs/work/README.md` (tabla de modelo, esfuerzo y modo), `docs/work/INDEX.md` (últimos IDs de tarea y de épica), `docs/STATUS.md` (fase actual) y la fila relevante de `docs/product/features.md`. Para `security`, consulta también la tabla de riesgos de `docs/architecture/security.md`. Para decisiones previas, busca con grep en `docs/decisions/LOG.md`.
2. **¿Es una iteración?** Si la petición empieza por un `T-NNNN` existente, trabaja en su carpeta: lee su `prompt.md` y su `log.md`.
   - Si la tarea está en `borrador` (por ejemplo, porque ya existe el diseño de la épica): reescribe su `prompt.md` con el detalle y pásala a `preparado`.
   - Si no: crea `prompt-0N.md` (siguiente número) con lo que falta. Mantén el mismo ID.
3. **Clasifica**: tipo, feature `F-XXX` (o "nueva"), fase (la actual salvo que encaje claramente en otra de `product/roadmap.md`) y prioridad.
4. **¿Una tarea o una épica?**
   - Es una **épica** si la petición incluye varias cosas relacionadas, si toca varias apps o capas con entregas separables, o si no cabe en una conversación (tamaño L o más).
   - En ese caso, divídela en tareas de tamaño S/M, cada una con una entrega verificable y en orden de dependencias.
   - Si la arquitectura no está decidida, la **primera tarea es de diseño**: `feature-analyst` escribe el spec de la épica y un ADR. Las tareas que dependen de ese diseño quedan en `borrador` (objetivo, entrega y dependencias, sin detalle técnico) y se afinan después con `/nuevo-prompt T-NNNN`.
   - **Enseña la partición antes de escribir** y pide confirmación con `AskUserQuestion`: tabla con orden, título, entrega, dependencias, estado y modelo.
5. **Localiza el contexto** con búsquedas dirigidas (máximo ~8 por tarea preparada): el bloque del módulo en `docs/_generated/api-endpoints.md` y `frontend-map.md`, y luego `grep` del símbolo o del texto de UI. Anota de 3 a 8 rutas `fichero:línea` relevantes. No leas ficheros enteros si no hace falta.
6. **Ambigüedad**: si falta una regla de negocio que cambia el plan, pregunta al usuario (como mucho 3 preguntas, con opciones). Lo que no bloquee el plan va a "Decisiones abiertas" del prompt o a "Preguntas abiertas" de la épica.
7. **Elige el lanzamiento** de cada tarea con la tabla de `docs/work/README.md`. Si es una feature nueva o el alcance es difuso, el primer agente es `feature-analyst`. Si toca auth, roles, tenant, integraciones o datos sensibles, `security` revisa al final. Una tarea de una sola capa y pequeña va **sin subagentes**.
8. **Escribe**:
   - Tarea suelta: `docs/work/<fase>/T-NNNN-<slug>/prompt.md`, siguiendo `docs/templates/prompt.md`.
   - Épica: `docs/work/<fase>/E-NN-<slug>/README.md` (siguiendo `docs/templates/epica.md`) y, dentro, una carpeta `T-NNNN-<slug>/prompt.md` por tarea, con `epica: E-NN` y su `depende_de`.
   - Los criterios de aceptación tienen que ser verificables, la verificación son comandos exactos, y cada prompt incluye su línea de changelog.
9. **Registra**:
   - Las filas en `docs/work/INDEX.md`: la épica en "Épicas" y cada tarea en "Tareas", la más reciente arriba.
   - Si es prioritaria, añádela a "Siguiente" en `docs/STATUS.md`.
   - **Cada decisión que haya tomado el usuario en esta conversación** va como línea `D-NNN` en `docs/decisions/LOG.md`, con origen `planificación` o el ID de la tarea o épica.
10. **Git** (`docs/git-workflow.md`):
    - Si estás en `dev`, commitea **solo** lo que has creado: `git add docs/work/<carpeta> docs/work/INDEX.md docs/STATUS.md docs/decisions/LOG.md && git commit -m "docs(T-NNNN|E-NN): preparar tarea|épica"`. Es la única excepción a "commits solo con confirmación" y solo cubre estos ficheros de docs.
    - Si estás en otra rama (hay una tarea en curso en esta carpeta), no commitees. Avisa de que queda sin commitear y de que se incluirá al ejecutarla.

## Respuesta al usuario (corta)

Tarea suelta:
```
T-NNNN · <título>  →  docs/work/<fase>/T-NNNN-slug/prompt.md
Lanzar:  claude --model <m> --effort <e> --permission-mode <modo>
Luego:   /ejecutar T-NNNN
Por qué: <1 línea>
Decisiones abiertas: <n o "ninguna">
```

Épica: la tabla de tareas (orden · ID · título · estado · comando de lanzamiento), cuál se lanza primero y cuáles quedan en `borrador`.
