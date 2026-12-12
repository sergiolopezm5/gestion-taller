---
id: T-0062
titulo: Asistente — separar varios trabajos y no inventar cliente con «no tengo cliente»
fase: F4-lanzamiento
tipo: bug
feature: F-VOICE
prioridad: P1
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [backend, qa]
rama: fix/T-0062-asistente-trabajos-sin-cliente
depende_de: []
---

# T-0062 · Asistente: separar varios trabajos y no inventar cliente

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo y escribe `/ejecutar T-0062`.
¿Por qué esta configuración? Bug de backend con la causa conocida (tokenizador y prompt).

## Objetivo

Hay dos fallos al dictar:
- «Crear una orden de reparación a la matrícula 7874JZV. No tengo cliente asignado y el trabajo es revisar los frenos» crea la Persona «asignado»;
- «cambio de aceite y pastillas de freno» sale como un solo trabajo.

Cuando el usuario dice que no tiene cliente, o no da un nombre, la OT o la cita se crea sin nombre de contacto y se ve «Sin nombre». Los trabajos distintos se separan; las piezas de un mismo trabajo («cambio de aceite y filtro») van juntas.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0005-asistente-voz.md` — tokenización de datos personales (SEC-29).
- `apps/backend/src/estimations/lib/job-text.ts:160-242` — `NAME_TRIGGER` (l.168, `cliente` es un disparador fuerte que acepta minúsculas), `NOT_NAME` (174-190) y `captureName` (207-242).
- `apps/backend/src/estimations/lib/personal-data.spec.ts:83-260` — tests del tokenizador; ya hay «no toca» con `cliente nuevo` y `cliente habitual`.
- `apps/backend/src/assistant/lib/assistant-prompt.ts:6-44` — prompt: `CREATE_WORK_ORDER` (l.21), regla 4 de los marcadores (l.40); todos los ejemplos traen un solo trabajo.
- `apps/backend/src/assistant/lib/assistant-actions.parser.ts:263-310` — `parseJobs` (máx. 10) y `parseContact`.
- `apps/backend/src/assistant/assistant-owner.resolver.ts:286-298` y `lib/assistant-entities.ts:355-363,431-451` — contacto → chip PERSON; un chip JOB por trabajo.
- `apps/backend/src/assistant/testing/phrases.ts:264-360` — fixtures de `CREATE_WORK_ORDER`.
- `apps/backend/src/assistant/assistant-applier.registry.ts:344-453` — crea la OT con `customerContactName` como texto libre (no crea cliente).

## Requisitos / criterios de aceptación

- [ ] El tokenizador no captura un nombre si el disparador `cliente` va negado: «no tengo cliente…», «sin cliente», «no hay cliente», «ningún cliente», «todavía/aún no tengo cliente», «cliente sin asignar». `NOT_NAME` incluye `asignado|asignada|desconocido|ninguno|todavía|aún|sin`.
- [ ] Siguen funcionando: «el cliente se llama Juan Pérez», «cliente Pepe», «a nombre de María», «para Luis».
- [ ] Prompt: una regla para que trabajos distintos unidos por «y», comas o «también» vayan como elementos separados de `jobs`, sin separar las piezas o pasos de un mismo trabajo («cambio de aceite y filtro», «pastillas y discos delanteros»); un ejemplo con 2 trabajos; y la regla de que, sin un marcador `[NOMBRE_n]`, `contact.name` va `null`. Igual para `CREATE_APPOINTMENT` si comparte la estructura.
- [ ] Sin contacto, el detalle del borrador y la OT enseñan «Sin nombre» y no hay chip de Persona con un texto inventado. Comprobar el frontend (`features/assistant/lib/entity-kinds.ts` y la cabecera de la OT) y ajustar el texto si hace falta; sería el único cambio de frontend.
- [ ] Tests (regla 8):
  - `personal-data.spec.ts` con las frases negadas de arriba (sin `[NOMBRE_n]`) y las positivas;
  - una frase en `testing/phrases.ts` con 2 trabajos (LLM simulado) que llega a 2 servicios en la OT;
  - un test que comprueba que el prompt contiene la regla de separar y el ejemplo.
- [ ] Guion manual con IA real (Groq o Gemini) en el log: las dos frases del objetivo y «cambio de aceite y filtro» (1 trabajo).
- [ ] Changelog (Corregido): «Asistente: separa varios trabajos dictados juntos y ya no inventa un cliente cuando dices que no lo tienes.»

## Fuera de alcance

- Cambiar de proveedor o modelo de IA.
- Un separador determinista de trabajos fuera del LLM.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna (D-364)

## Plan sugerido por agente

1. **backend**: tokenizador, prompt y, si hace falta, el texto «Sin nombre».
2. **qa**: tests y guion con IA real.

## Verificación

```bash
cd apps/backend && pnpm build && pnpm test -- estimations assistant
npx eslint src/estimations/lib/job-text.ts src/assistant/lib/assistant-prompt.ts   # sin --fix
# Docker local con IA real: dictar las frases del objetivo
```
