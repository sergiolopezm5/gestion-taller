---
id: E-02
titulo: Asistente de voz para el taller
fase: F5-features
features: [F-VOICE]
estado: preparado
creado: 2026-12-01
---

# E-02 · Asistente de voz para el taller

## Objetivo

Un botón de micrófono permite dictar lo que se quiere hacer (fichar, apuntar mano de obra y material en una OT, crear una OT). La app transcribe, la IA interpreta y se muestra un **borrador** que la persona valida, corrige o vuelve a dictar. Un mecánico crea borradores que aprueba ADMIN o RECEPTIONIST. La IA nunca escribe en la BD. Presupuestos quedan para la siguiente iteración.

Entrada de la épica: [brief.md](brief.md) (alcance, reglas de resolución, privacidad, criterios).

## Decisiones de partida

- Alcance v1: fichar/parar, mano de obra, material (inventario o placeholder) y crear OT (D-087)
- Permisos: todos dictan; los cambios del mecánico en la OT los aprueba ADMIN/RECEPTIONIST; el fichaje propio pide un toque y no necesita aprobación (D-088)
- Voz a texto configurable por taller: Groq Whisper, Gemini, OpenAI o navegador (D-089)
- Los fichajes se interpretan con un analizador sin IA; el resto con el LLM ya configurado, tras `sanitizeForAi` (brief)
- Dependencia externa: HTTPS en el taller (SEC-06, D-050/D-028); sin él no hay micrófono en producción

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0017 · Diseñar el asistente de voz | `spec.md` con acciones, esquema del borrador, flujo de aprobación, proveedores STT, permisos y privacidad; ADR | — | preparado |
| 2 | T-0018 · Backend del asistente | Spike de audio, STT multi-proveedor, interpretar, borrador persistido, aprobar y aplicar, fichajes por voz | T-0017 | borrador |
| 3 | T-0019 · Frontend del asistente | Botón global y en la OT, grabadora, vista del borrador, bandeja de aprobación, ajustes de STT | T-0018 | borrador |
| 4 | T-0020 · Seguridad y regresión | Revisión de `security`, tests de aislamiento y juego de 30 frases, docs y changelog | T-0019 | borrador |

- `borrador` = depende del diseño. Antes de lanzarla: `/nuevo-prompt T-NNNN`.
- La puesta en producción del frontend exige HTTPS en el taller.

## Preguntas abiertas de la épica

- Con qué permisos se aplica un borrador aprobado por RECEPTIONIST (hoy solo ADMIN crea piezas y mano de obra)
- Retención del borrador (propuesta 30 días) y si el asistente es una feature del plan (T-0006)
- Crear OT por voz: ¿requiere aprobación siempre o solo para mecánicos?
- Qué proveedor viene preseleccionado y cómo se avisa de la privacidad del audio
- Quién resuelve HTTPS y cuándo (SEC-06)
