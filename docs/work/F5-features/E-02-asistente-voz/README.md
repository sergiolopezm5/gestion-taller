---
id: E-02
titulo: Asistente de voz para el taller
fase: F5-features
features: [F-VOICE]
estado: en-curso
creado: 2026-12-01
---

# E-02 · Asistente de voz para el taller

## Objetivo

Un botón de micrófono permite dictar lo que se quiere hacer (fichar, apuntar mano de obra y material en una OT, crear una OT y citas, D-140). La app transcribe, interpreta y muestra un **borrador** que la persona valida, corrige o vuelve a dictar. La mano de obra y el material que dicta alguien que no es ADMIN quedan pendientes de aprobación de un ADMIN. La IA nunca escribe en la BD. Presupuestos quedan para la siguiente iteración.

Entrada de la épica: [brief.md](brief.md). Ampliación (2026-12-02, D-139 a D-141): [ampliacion-paridad-y-citas.md](ampliacion-paridad-y-citas.md). Diseño: [spec.md](spec.md) y [ADR 0005](../../../decisions/0005-asistente-voz.md).

## Decisiones de partida

- Alcance v1: fichar/parar, mano de obra, material (inventario o placeholder) y crear OT (D-087)
- Todos dictan; el fichaje propio pide un toque y no necesita aprobación (D-088)
- **Aprobación de mano de obra y material: solo ADMIN** (SUPERADMIN lo implica). Se aplica con la identidad del ADMIN y sin cambiar roles de endpoints; se registran autor y aprobador. Matiza D-088: RECEPTIONIST no aprueba (D-092)
- **Crear OT por voz: solo RECEPTIONIST, ADMIN y SUPERADMIN**, sin aprobación; MECHANIC y ADMINISTRATION, bloqueada con el motivo (D-093)
- Voz a texto configurable por taller: Groq Whisper, Gemini, OpenAI o navegador (D-089). **Groq preseleccionado** si el plan incluye la IA; si no, navegador. Aviso de privacidad sin aceptación obligatoria (D-094)
- **Borrador 30 días; el audio no se guarda nunca** (D-095)
- **Venta**: básico (navegador o texto + fichajes) para todos; STT en la nube e interpretación con LLM = feature de plan `voiceAi`, leída del indicador local `voiceAiAllowed`; `license: null` no lo cambia (D-096)
- El LLM no ve ids ni datos de la BD; los datos personales se tokenizan y se reinyectan (`sanitizeForAi` no basta) (D-097)
- Un borrador = una OT; fichaje y crear OT van solos (D-098) · Refactor de la IA a `src/ai/` (D-099) · Limitador por usuario y por taller (D-100)
- Dependencia externa: HTTPS en el taller, T-0021 (SEC-06, D-091). Sin él, solo texto (D-102)
- **Ampliación 2026-12-02 (revisión de T-0019b):** paridad con el modo manual en datos, no en permisos (D-139)
- Citas por voz en la v1, sin eliminar; cambia D-087 (D-140)
- Detalles de citas: nombre tokenizado, 3 huecos con «Otra hora», fechas calculadas por el backend, una sola T-0020 al final (D-141)

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0017 · Diseñar el asistente de voz | `spec.md` con acciones, esquema del borrador, flujo de aprobación, proveedores STT, permisos y privacidad; ADR 0005 | — | hecho |
| 2 | T-0018a · Backend: núcleo y fichajes (M) | Migración (`AssistantDraft`, ajustes), módulo `assistant` con borradores por texto, analizador de fichajes, resolución de matrícula/OT/trabajo, matriz de roles, caducidad, limitador, `tenant:features --voice-ai` | T-0017 | hecho |
| 3 | T-0018b · Backend: IA, voz a texto y plan (M) | Refactor `src/ai/`, STT Groq/OpenAI/Gemini, tokenización, MO/material/crear OT, aprobación, volver a hablar, gating `voiceAi`, spike de Groq, `voiceAi` en el catálogo de la plataforma | T-0018a | hecho |
| 4 | T-0019a · Frontend: grabadora, borrador y fichajes (M) | Spike de `MediaRecorder`/Web Speech, botón global y en la OT, grabadora, vista del borrador, fichajes, Ajustes > Asistente con aviso de privacidad | T-0018a, T-0018b | hecho |
| 5 | T-0019b · Frontend: acciones con IA y bandeja (M) | Tarjetas de MO, material y crear OT, volver a hablar, bandeja `/asistente` con aprobación | T-0018b, T-0019a | hecho |
| 6 | T-0022 · Paridad del asistente con el modo manual (M) | Fallos 1-7 de la ampliación (unidades primero, con test) y trabas de datos de §1; permisos sin cambios (D-139) | T-0019b | hecho |
| 7 | T-0023 · Backend: crear cita por voz (M) | Parser, fechas (`spoken-date`), teléfonos y `[NOMBRE_n]`, resolver, applier y ~12 frases (D-140, D-141) | T-0018b, T-0022 | hecho |
| 8 | T-0024 · Backend: acciones sobre citas existentes (M) | Mover, estado, añadir trabajos y asignar mecánico; duda con valor por defecto; volver a hablar | T-0023 | hecho |
| 9 | T-0025 · Frontend: tarjetas de cita (M) | Tarjetas de crear y de acciones sobre citas, huecos, «Otra hora» y mecánico | T-0024 | preparado |
| 10 | T-0020 · Seguridad y regresión (S→M) | Al final y cubre también las citas (D-141): tokenización, roles, aislamiento de `appointmentId`, frases de citas y revisión de `security` | T-0025 | borrador |

- `borrador` = depende del diseño. Antes de lanzarla: `/nuevo-prompt T-NNNN`.
- La partición sustituye a T-0018 y T-0019 únicas (D-101). Las carpetas `T-0018-*` y `T-0019-*` con sus prompts en borrador se rehacen con `/nuevo-prompt`.
- La puesta en producción con micrófono exige HTTPS en el taller (T-0021).
- Fuera de la épica: T-0026 (bug de lectura de clientes y vehículos para RECEPTIONIST y ADMINISTRATION), en `ampliacion-paridad-y-citas.md` §Aparte.

## Requisito para T-0025 (pedido del usuario, 2026-12-03, en la revisión de T-0024)

- Debajo de «Has dicho» y del texto, el borrador muestra **controles manuales con los datos relevantes de cada acción**, para corregir solo lo que haga falta sin volver a hablar ni reescribir el texto. Vale para **todos** los tipos de acción (fichaje, MO, material, crear OT, crear cita y las acciones sobre citas), no solo para las citas.
- Ejemplo de crear cita: matrícula (o vehículo), servicios, fecha y hora (hueco u «Otra hora»), mecánico y los datos que falten (contacto opcional, como en el modo manual).
- Cada control usa el `PATCH /assistant/drafts/:id` que ya existe (campos en los `contrato.md` de T-0023 y T-0024). Una duda sin control editable («Falta un dato» a secas) no es aceptable.
- Las tarjetas editables de T-0019b se revisan con el mismo criterio.

## Preguntas abiertas de la épica

Cerradas en el diseño (respuestas en el [ADR 0005](../../../decisions/0005-asistente-voz.md)): permisos al aplicar, retención y feature de plan, aprobación de crear OT, proveedor preseleccionado y aviso, y HTTPS.

Detalles cerrados por el usuario el 2026-12-01 (D-103):
- Los minutos de MO dictados van a `billedMinutes`, y a `estimatedMinutes` solo si la labor es nueva
- La MO dictada por un mecánico se le asigna a él
- `voiceAiAllowed` se activa con el script en el taller en producción
- Límites de 10/min y 200/día por usuario, y 1.000/día por taller
- Material del catálogo sin ficha de inventario: placeholder
- Autor y aprobador se conservan solo los 30 días del borrador
