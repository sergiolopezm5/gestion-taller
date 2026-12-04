---
id: T-0027
titulo: Asistente: extraer datos de la frase y control manual por dato
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: borrador          # depende del diseño de T-0020 y del borrador de la épica
creado: 2026-12-04
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [feature-analyst, backend, frontend, qa, security, docs-keeper]
rama: feat/T-0027-asistente-datos-extraidos
depende_de: [T-0020]
---

# T-0027 · Asistente: extraer datos de la frase y control manual por dato

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/nuevo-prompt T-0027` para afinarla antes de `/ejecutar T-0027`.
¿Por qué esta configuración? Cambia el contrato del borrador (backend y pantalla) y toca la privacidad del texto enviado a la IA.

## Objetivo

Idea del usuario (2026-12-04): tras analizar la voz, el asistente extrae todos los datos relevantes de la frase (matrícula, fechas, referencias de pieza, modelos, neumáticos…) y los muestra como campos con control manual por dato, en lugar de pedir corregir el texto dictado o volver a hablar.

## Contexto mínimo (leer solo esto)

- `docs/decisions/LOG.md` D-178 — por qué SEC-31 se acepta y esta tarea es la solución de fondo
- `docs/architecture/security.md` SEC-31 y SEC-32 — riesgos que reduce
- `docs/work/F5-features/E-02-asistente-voz/T-0020-seguridad-regresion-asistente-voz/log.md` — estado del asistente tras T-0020
- `docs/work/F5-features/E-02-asistente-voz/T-0025-frontend-tarjetas-cita/prompt.md` — controles editables de las tarjetas (D-161, D-162)

## Requisitos / criterios de aceptación

- [ ] Por cada acción, el backend devuelve los datos extraídos con su origen (texto dictado o deducido) y un control editable por dato.
- [ ] Matrículas, referencias y fechas dictadas con palabras se extraen en el backend y no dependen de editar el texto.
- [ ] Ningún dato personal nuevo llega al LLM sin tokenizar (SEC-31, SEC-32).
- [ ] Tests: frases reales de D-178 (referencias de pieza, modelos, neumáticos) sin falsos positivos de matrícula.
- [ ] Docs: `features.md` F-VOICE y `security.md` SEC-31.
- [ ] Changelog: texto para el usuario del taller.

## Fuera de alcance

- Presupuestos y nuevas acciones del asistente.
- Endurecer SEC-35 (lectura de borradores de otros, D-182), salvo que el diseño lo pida.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Si el borrador guarda los datos extraídos en el JSON o en columnas nuevas (migración aditiva).
- Si la extracción sustituye al bloqueo por matrícula dudosa o solo la complementa (D-178 no bloquea el envío).

## Plan sugerido por agente

1. **feature-analyst**: evaluar la idea frente a D-178 y al borrador actual; proponer el contrato del `PATCH`.
2. **backend**: extracción por acción y controles por dato; tests con las frases.
3. **frontend**: controles por dato en las tarjetas (sin texto libre nuevo).
4. **qa** y **security**: falsos positivos y privacidad del texto enviado al LLM.

## Verificación

```bash
cd apps/backend && pnpm test -- src/assistant src/ai
cd apps/backend && pnpm build
cd apps/frontend && pnpm build
node scripts/docs/generate.mjs --check
```
