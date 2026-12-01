# 0005 · Asistente de voz: borrador confirmado por personas, IA sin acceso a la BD y voz a texto por taller

**Fecha:** 2026-12-01 · **Estado:** aceptada (T-0017; D-092 a D-103 aprobadas por el usuario el 2026-12-01)

Aplica D-087 a D-091 y fija D-092 a D-103. Diseño completo en [`docs/work/F5-features/E-02-asistente-voz/spec.md`](../work/F5-features/E-02-asistente-voz/spec.md).

## Contexto

El taller quiere dictar lo que hace (fichar, apuntar mano de obra y material, abrir OT) en lugar de teclearlo. Eso abre una **nueva vía de escritura** en la OT y manda **audio y texto a terceros** (proveedores de voz a texto y de LLM). La app está en producción en un taller real, es multi-tenant y se vende también como instancia dedicada. Las restricciones son:
- no ampliar permisos;
- no dejar que la IA escriba en la BD;
- no sacar datos personales sin necesidad;
- funcionar sin IA y sin internet;
- respetar el modelo de licencias de T-0006, donde `license: null` no cambia nada.

## Decisión

1. **Borrador siempre, IA nunca escribe.**
   - Cada dictado produce un `AssistantDraft` persistido (transcripción + acciones con esquema cerrado v1). La persona lo confirma. El backend revalida y aplica llamando a los **servicios existentes** (`TimeEntriesService`, servicios de `work-order-services`, `WorkOrderPartsService`, `WorkOrdersService`).
   - El borrador caduca a los **30 días** de crearse. El **audio no se guarda nunca** (D-095).
2. **Permisos sin cambios en los endpoints** (D-092, D-093):
   - fichaje propio: un toque, sin aprobación (D-088);
   - mano de obra y material: los aplica **solo ADMIN** (o SUPERADMIN); si los dicta otro rol, quedan pendientes de un ADMIN, que los aplica **con su identidad y su rol**;
   - crear OT: solo RECEPTIONIST, ADMIN y SUPERADMIN, sin aprobación.
   Se registran autor y aprobador en el borrador.
3. **La IA no ve la BD** (D-097).
   - El LLM recibe solo el texto del usuario, con las matrículas habladas normalizadas y los datos personales tokenizados (marcadores numerados que el backend reinyecta).
   - Devuelve **pistas de texto, nunca ids**. Todo id lo pone y lo verifica el backend dentro del tenant.
   - Los fichajes se interpretan con un analizador determinista, sin IA.
4. **Dos proveedores separados** (D-094, D-099):
   - voz a texto configurable por taller (Groq Whisper, OpenAI, Gemini o el navegador), con URL fija por proveedor;
   - interpretación con el LLM ya configurado en Ajustes > IA.
   La capa de IA se refactoriza a `src/ai/`, con `LlmProvider.completeJson` y `SpeechToTextProvider.transcribe`.
5. **Venta** (D-096):
   - el asistente básico (navegador o texto, fichajes) es para todos;
   - el STT en la nube y la interpretación con LLM son la **feature de plan `voiceAi`**;
   - en el taller se lee de un indicador local `voiceAiAllowed` (patrón `plateLookupAllowed`), que hoy pone un script y mañana el agente (T-0008a) desde `license.features.voiceAi`;
   - `license: null` no lo toca.
6. **HTTPS** (D-102): sin contexto seguro solo hay texto; el micrófono en producción depende de T-0021 (D-091).

## Respuestas a las preguntas abiertas

### De la épica (README de E-02)

| Pregunta | Respuesta |
|---|---|
| ¿Con qué permisos se aplica un borrador aprobado por RECEPTIONIST? | RECEPTIONIST **no aprueba** (decisión del usuario, D-092). Aprueba solo ADMIN, y el borrador se aplica con su identidad y rol. No se amplían roles. |
| Retención del borrador y si el asistente es feature del plan | **30 días** fijos desde la creación, con purga diaria (D-095). Básico para todos; la IA es la feature de plan `voiceAi` (D-096). |
| Crear OT por voz: ¿aprobación siempre o solo para mecánicos? | Sin aprobación para R, A y SA; **bloqueada** para M y AD (D-093). |
| Proveedor preseleccionado y aviso de privacidad | **Groq Whisper** si el plan incluye `voiceAi`; si no, el navegador. Aviso visible en Ajustes > Asistente, sin aceptación obligatoria (D-094). |
| Quién resuelve HTTPS y cuándo (SEC-06) | **T-0021**, tarea suelta en paralelo con E-02 (D-091). El asistente no se publica con micrófono hasta cerrarla (D-102). |

### Del brief

| Pregunta | Respuesta |
|---|---|
| 1. Permisos de mecánico y recepción para MO y material | Opción (c) del brief, con aprobación solo de ADMIN (D-092). |
| 2. ¿Fichaje sin confirmación si no hay dudas? | No: siempre un toque (D-088). |
| 3. STT por defecto: Groq Whisper o navegador | Groq Whisper con la feature; navegador sin ella (D-094). |
| 4. Retención y feature de plan | Ver arriba (D-095, D-096). |
| 5. ¿Crear OT en la v1? | Sí (D-087), con los roles de D-093. |
| Con qué permisos se aplica (pregunta nueva del brief) | Con los del aprobador (ADMIN); no es una acción del sistema (D-092). |

### Detalles cerrados por el usuario (D-103)

- Minutos de MO: a `billedMinutes`, y a `estimatedMinutes` solo si la labor es nueva.
- La MO dictada por un mecánico se le asigna a él.
- `voiceAiAllowed` se activa por script en el taller en producción.
- Límites: 10/min y 200/día por usuario, y 1.000/día por taller.
- Material sin ficha de inventario: placeholder.
- Autor y aprobador se conservan solo los 30 días del borrador.

## Consecuencias

- (+) Ningún rol gana permisos de escritura; la aprobación de ADMIN y la revalidación al aplicar acotan errores de transcripción e inyecciones.
- (+) Funciona sin IA (fichajes) y sin internet (texto con el analizador), como exige `deployment-models.md`.
- (+) Se vende por plan sin código distinto por cliente; encaja con T-0006 y con el futuro agente.
- (+) El refactor de la IA sirve para futuras funciones (presupuestos por voz).
- (−) El audio sale a terceros si se usa STT en la nube (o el dictado de Chrome). Se mitiga con el aviso, el navegador en el dispositivo o el texto; en el futuro, Whisper local en dedicadas.
- (−) Nueva tabla con transcripciones (dato personal) durante 30 días.
- (−) Añadir `voiceAi` al catálogo toca el contrato v1. Es aditivo, pero la plataforma tiene que desplegarse antes que cualquier instancia que informe la feature.
- (−) Sin HTTPS el valor se reduce al campo de texto.
- (−) El limitador en memoria no sobrevive a reinicios ni se comparte entre réplicas (hoy hay una).

## Alternativas descartadas

- **Ampliar roles de `parts`, `labors` y `services` a MECHANIC o RECEPTIONIST.** Ampliaría la superficie de escritura también fuera del asistente, y el usuario quiere que solo ADMIN decida sobre lo que se cobra.
- **Aplicar como "acción del sistema" a nombre de autor y aprobador.** Necesitaría una vía que salte los guards. Con aprobación solo de ADMIN, no hace falta.
- **Que el LLM devuelva ids** (pasándole el catálogo de materiales, OT o trabajos). Expone datos del taller a terceros y abre la puerta a ids inventados o ajenos.
- **Un solo paso audio → acciones con un LLM multimodal** (Gemini). Ata el STT al LLM, impide usar el navegador o Whisper y manda el audio entero al LLM.
- **Guardar el audio** para depurar o reentrenar. Es un dato personal sin necesidad clara.
- **Asistente entero como feature de plan.** Dejaría sin fichaje por voz (sin coste para el proveedor) a los talleres del plan básico.
