# Sistema de trabajo · prompts y tareas

## Operativa diaria (qué chat usar)

| Chat | Para qué | Modelo | Cuándo abrir uno nuevo |
|---|---|---|---|
| **Planificación** | `/nuevo-prompt`, dudas, ideas, revisar STATUS/roadmap, evaluar resultados | sonnet (opus si estás diseñando algo grande) | Uno por sesión de trabajo (p.ej. cada día) o cuando se alargue mucho. No hace falta que sea siempre el mismo: todo queda en `docs/` |
| **Tarea** | `/ejecutar T-NNNN`: programa, prueba, te pregunta si está lista y, si apruebas, la cierra | lo que diga el prompt | **Siempre uno nuevo por tarea**, y se cierra al terminar |

- El chat de planificación **no programa**: prepara prompts. Si te surge un bug mientras planificas → `/nuevo-prompt`, no lo arregles ahí.
- Puedes preparar varios prompts seguidos en el mismo chat de planificación; cada uno se commitea en `dev`.
- Revisión de resultados: al final, `/ejecutar` te dice cómo probarlo y te pregunta si está lista. Puedes **aprobar y cerrar** (hace log, decisiones, changelog, commit y merge a `dev`), **pedir cambios** en el mismo chat, **cerrar sin merge** o **dejarla abierta**. No hace falta escribir `/cerrar-tarea`: queda para cerrar a mano una tarea cuya conversación se cortó.
- Si aparece trabajo nuevo, `/nuevo-prompt T-NNNN <qué falta>` → `prompt-02.md`.
- **Peticiones grandes o con varias partes relacionadas**: `/nuevo-prompt` propone una **épica** (`E-NN`) con varias tareas ordenadas y te la enseña antes de escribirla. Si el diseño no está hecho, la primera tarea es de diseño y el resto queda en `borrador`; cuando termine el diseño, cada borrador se afina con `/nuevo-prompt T-NNNN` y se lanza.
- **Decisiones**: lo que decidas al planificar o durante una tarea queda en `docs/decisions/LOG.md`, y lo entregado en `CHANGELOG.md`. Lo escriben las skills; tú no tienes que hacer nada.
- **Una tarea a la vez en la carpeta del repo.** Para trabajar dos en paralelo: un worktree por tarea (`docs/git-workflow.md`) y un chat abierto en cada worktree.
- Cambios minúsculos (una errata) también pasan por `/nuevo-prompt`: el prompt saldrá corto, con sonnet/low, y queda la traza.

## Ciclo de una tarea

```
1. /nuevo-prompt <qué quieres>     (cualquier conversación; barata: Sonnet)
      → crea docs/work/<fase>/T-NNNN-slug/prompt.md + fila en INDEX.md (commit en dev)
      → te dice con qué modelo, esfuerzo y modo lanzarla
2. Nueva conversación con esos parámetros, p.ej.:
      claude --model opus --effort high --permission-mode plan
   y escribe:  /ejecutar T-NNNN
      → crea la rama feat|fix|hotfix/T-NNNN-slug
      → la sesión principal hace de ORQUESTADOR: plan → (apruebas) → delega en agentes → tests y verificación
      → "¿Está lista?" → apruebas →
      → CIERRE: log.md, decisions/LOG.md, CHANGELOG.md, INDEX, STATUS, docs generadas → commit → merge a dev
3. Release: /release-check en dev → novedades desde CHANGELOG → merge a main + tag (tú)
```

Si una tarea necesita otra vuelta (bug tras revisión, ampliación), `/nuevo-prompt` crea `prompt-02.md` en **la misma carpeta**; el historial queda junto.

## Estructura

```
docs/work/
  INDEX.md                         una línea por tarea (registro maestro)
  F1-seguridad/
    T-0001-registro-superadmin/
      prompt.md                    prompt listo + metadatos de lanzamiento
      spec.md                      (opcional) evaluación de feature-analyst
      log.md                       qué se hizo, decisiones, ficheros, verificación, pendiente
  F4-lanzamiento/                  (ejemplo)
    E-01-plataforma/               épica: varias tareas relacionadas
      README.md                    objetivo, decisiones, tareas en orden y dependencias
      spec.md                      (opcional) diseño de feature-analyst
      T-0005-diseno/prompt.md      cada tarea, con su carpeta como siempre
      T-0006-esqueleto/prompt.md   (estado borrador hasta que se afina)
```

Fases: `F0-sistema F1-seguridad F2-ui F3-refactor F4-lanzamiento F5-features` (ver `product/roadmap.md`). Bugs sueltos: van a la fase en curso salvo que pertenezcan claramente a otra.

## Elegir modelo, esfuerzo y modo

| Tipo de tarea | Modelo | Esfuerzo | Modo | Agentes |
|---|---|---|---|---|
| Copy, estilo, typo, 1 fichero | sonnet | low | acceptEdits | ninguno (sesión directa) |
| Bug acotado (causa conocida o 1 capa) | sonnet | medium | acceptEdits | qa (test de regresión) |
| Bug con causa desconocida | opus | high | plan | qa |
| Feature pequeña de 1 capa | sonnet | medium | plan | frontend **o** backend, qa |
| Feature full-stack / schema | opus | high | plan | backend → frontend → qa → security |
| Unificación UI de una feature | sonnet | medium | acceptEdits | frontend |
| Refactor transversal | opus | high | plan | backend/frontend, qa |
| Seguridad / auth / tenant | opus | high | plan | security → backend → qa → security |
| Evaluar una idea (sin código) | opus | medium | plan | feature-analyst |
| Auditoría (solo lectura) | opus | high | plan | security o explorador |
| Documentación / estado | haiku | low | acceptEdits | docs-keeper |
| Release | sonnet | medium | default | qa (`/release-check`) |

Criterios: **opus** cuando hay que razonar con ambigüedad, arquitectura o seguridad; **sonnet** cuando el qué está claro y es ejecutar; **haiku** para tareas mecánicas. Sube el esfuerzo antes de subir de modelo si la tarea está clara pero es delicada. **Modo `plan`** siempre que toque varias capas, el schema o la seguridad: te deja aprobar antes de escribir. `auto` solo para tareas ya planificadas y acotadas.

Comandos: modelo `/model` o `--model`; esfuerzo `/effort <nivel>` o `--effort`; modo Shift+Tab o `--permission-mode`.

## Reglas de ahorro de tokens

- Los agentes leen `docs/` antes que el código y solo la parte que necesitan (`docs/README.md` dice qué).
- El prompt de la tarea ya enumera los ficheros relevantes: no se explora el repo entero.
- Una conversación = una tarea. Al aprobarla se cierra; la siguiente, en una conversación nueva (el contexto limpio es más barato). En una épica, también una conversación por tarea.
- Subagentes solo cuando aportan: trabajo en otra capa, revisión independiente o exploración amplia. Una tarea pequeña la hace la sesión principal.
- El `log.md` es lo que lee la siguiente sesión, no el historial de la conversación: escríbelo para que baste.
