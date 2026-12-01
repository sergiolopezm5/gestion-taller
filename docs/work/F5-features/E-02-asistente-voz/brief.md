# Brief · Asistente por voz (feature nueva, F-VOICE propuesta)

> Entrada para `/nuevo-prompt` y `feature-analyst`. Redactado el 2026-12-01 con el usuario. Lo marcado **(a confirmar)** lo cierra el análisis.


## Decisiones del usuario (2026-12-01, prevalecen sobre lo que diga el resto del brief)

- **Permisos**: todos los roles pueden dictar. Lo que escribe en la OT un mecánico (mano de obra, material, crear OT) queda como borrador que **aprueban ADMIN o RECEPTIONIST**. El fichaje propio no necesita aprobación, pero **siempre pide un toque de confirmación**.
- **Transcripción**: configurable por taller en Ajustes: Groq Whisper, Gemini u OpenAI (clave propia) y, como alternativa, el navegador (Web Speech API). Sin valor único por defecto asumido por el diseño más allá de lo que proponga T-0017.
- **Presupuestos**: no entran; son la siguiente iteración (módulo aún inexistente).
- **Partición**: 4 tareas (diseño, backend, frontend, seguridad y regresión).
- Pregunta nueva para el diseño: RECEPTIONIST hoy no puede crear piezas ni mano de obra (solo ADMIN). Al aprobar, ¿el borrador se aplica con permisos del aprobador (hay que ampliar roles) o como acción del sistema registrada a nombre de ambos?

## Objetivo

Que cualquier usuario del taller diga en voz alta lo que quiere hacer y la app lo convierta en un **borrador** que solo tenga que validar, corregir o volver a dictar. La IA nunca escribe en la BD: propone; el backend valida y la persona confirma.

## Alcance v1

| Acción | Ejemplo hablado | Qué hace en la app | Roles hoy (sin cambiar permisos) |
|---|---|---|---|
| Iniciar fichaje propio | "Empieza fichaje en la 1234 BCD" | `POST /time-entries/start` (startOwn) sobre la OT abierta del vehículo y un trabajo de esa OT | MECHANIC, ADMIN, SUPERADMIN |
| Parar fichaje propio | "Para fichaje" / "termino" | Para el fichaje activo del usuario | todos (el propio) |
| Apuntar mano de obra | "Ponle hora y media de mano de obra a la 1234 BCD por el embrague" | Crea `WorkOrderServiceLabor` (y el `WorkOrderService` si no existe) con minutos | ADMIN (endpoint solo A) |
| Apuntar material | "Apunta 4 litros de aceite 5W30 y un filtro a la 1234 BCD" | Crea `WorkOrderPart`: material/artículo del inventario si encaja; si no, placeholder | ADMIN (endpoint solo A) |
| Crear OT | "Abre una OT a la 1234 BCD, cambio de pastillas delanteras" | Crea la OT con sus trabajos y la estimación de tiempos actual | cualquier rol (SEC-07) |

Fuera de la v1: presupuestos (siguiente iteración, el módulo aún no existe), citas, alta de cliente/vehículo, fichar a otro mecánico ("ficha a Juan…", `POST /time-entries/admin`), varias OT en una frase.

## Permisos

- Cada usuario puede usar el asistente; **cada acción se aplica con las mismas reglas que si la hiciera a mano** (mismos roles y mismas validaciones de servicio). El asistente no da permisos nuevos.
- Si una acción no está permitida al rol, el borrador la muestra bloqueada con el motivo, no falla al aplicar.
- **(a confirmar)** Con la matriz actual, solo ADMIN apunta mano de obra y material: un mecánico solo podría fichar. Opciones: (a) dejarlo así; (b) permitir a MECHANIC apuntar material/MO en OT en las que trabaja (cambio de roles en `work-order-parts`/`labors`, revisar con `security`); (c) que el mecánico cree el borrador y un ADMIN lo apruebe.

## Flujo de uso

1. Botón de micrófono global (barra superior; flotante en móvil) y otro **dentro de la ficha de OT**, que ya fija la OT y evita dictar la matrícula.
2. Pulsar → grabar (máx. 60 s) → soltar/parar. Siempre hay campo de texto alternativo (ruido de taller, pruebas).
3. Se muestra la **transcripción editable** y, debajo, una tarjeta por acción con sus datos resueltos (vehículo, OT, trabajo, material, cantidad, minutos) y las dudas como selectores (`EntityPicker`): "hay 2 OT abiertas", "¿qué trabajo?", "material no encontrado → se apunta como pendiente".
4. Botones: **Aplicar** · **Volver a hablar** (manda el borrador actual + nuevo audio y devuelve el borrador corregido) · **Descartar**.
5. Fichajes: tarjeta de una sola acción con confirmación de un toque. **(a confirmar)** ¿ejecutar sin confirmar cuando no hay ninguna duda?

## Reglas de resolución (backend, siempre dentro del tenant)

- Matrícula dictada ("uno dos tres cuatro be ce de") → normalizar y validar formato español → `Vehicle` del tenant → OT abierta (no DELIVERED/CANCELLED/facturada). 0 o varias → duda.
- Fichaje: necesita `workOrderServiceId`. Si la OT tiene un solo trabajo pendiente, o uno asignado al mecánico, se elige solo; si no, duda. Respeta reglas actuales (OT editable, labor cerrada, asignada a otro, OT en WAITING_PARTS) y "un fichaje activo por usuario".
- Material: búsqueda por nombre/referencia en `Material`/inventario; sin coincidencia clara → `isPlaceholder` (entra en el circuito de compras como hoy). Unidades y cantidades normalizadas.
- Trabajo: encaje con `ServiceTemplate` (`normalizeJobName`); minutos sugeridos con `EstimationsService`.
- Mecánico por nombre: se resuelve localmente contra usuarios del tenant.

## Transcripción e interpretación (propuesta)

Dos pasos separados, cada uno con su proveedor:

1. **Voz → texto (STT)**, configurable por taller:
   - `GROQ_WHISPER` (recomendado por defecto): Whisper large-v3-turbo, plan gratuito amplio (~2.000 peticiones/día, ~8 h de audio/día, según fuentes no oficiales), buen español, compatible con la API OpenAI que ya usamos (`/audio/transcriptions`). Es Groq, no Grok (xAI).
   - `BROWSER`: Web Speech API, sin clave ni cuota. Chrome/Edge/Android (modo en el dispositivo con `processLocally` desde Chrome 139, paquete es-ES), Safari sí, Firefox no. Calidad menor con matrículas y jerga.
   - `GEMINI`: audio directo a Gemini; solo si la cuota gratuita del proyecto da (en 2026 se reportan recortes fuertes en Flash).
   - Futuro: Whisper local (whisper.cpp / faster-whisper) para dedicados o talleres que no quieran sacar audio.
2. **Texto → acciones**:
   - **Fichajes con analizador determinista** (sin IA): frases cortas y fijas, instantáneo, gratis, funciona aunque no haya IA configurada.
   - **Resto con LLM** usando el proveedor ya configurado en Ajustes (Gemini Flash-Lite / Groq Llama), con salida JSON por esquema y una lista cerrada de acciones.
   - Antes de mandar el texto al LLM se sustituyen matrículas, teléfonos y correos por marcadores (`sanitizeForAi` ya existe): el LLM nunca ve datos personales y el backend reinyecta los valores.

## Privacidad y seguridad

- No se guarda el audio. Se guarda el borrador (transcripción, acciones, resultado) con caducidad **(a confirmar: 30 días)** para trazabilidad.
- Aviso en Ajustes de que el audio va al proveedor de STT elegido; los planes gratuitos pueden usar los datos para entrenar.
- Prompt injection acotado: lista cerrada de acciones, validación de todo id contra el tenant, confirmación humana.
- Límite de tamaño (60 s / ~1 MB) y límite de peticiones por usuario (no hay rate limiting aún, SEC-02).
- Revisión del agente `security` (integración externa nueva + nueva vía de escritura).

## Prerrequisitos

- **HTTPS en el taller** (SEC-06): sin contexto seguro el navegador no da micrófono. Antes, resolver el 443 compartido con la plataforma (D-050 / D-028).
- Spike corto: grabación en Chrome, Safari iOS y Android (webm/mp4), latencia y acierto de Groq Whisper con 30 frases reales del taller (matrículas, marcas, jerga).
- Feature del plan (T-0006) para poder venderla aparte **(a confirmar)**.

## Contexto en el código

- IA: `apps/backend/src/estimations/ai-settings.service.ts` (proveedor y clave cifrada por taller), `providers/ai-estimator.provider.ts` (JSON validado, errores), `providers/gemini.provider.ts`, `providers/openai-compatible.provider.ts` (Groq ya es la base por defecto), `lib/job-text.ts` (`sanitizeForAi`, `normalizeJobName`).
- Fichajes: `time-entries.controller.ts` (`start` M,A,SA; `stop`; `admin` R,AD,A,SA), `dto/start-own-entry.dto.ts` (`workOrderServiceId` obligatorio), reglas en `time-entries.service.ts` (~L275-310).
- OT: `WorkOrderService`, `WorkOrderServiceLabor`, `WorkOrderPart` (`isPlaceholder`) en `prisma/schema.prisma`; endpoints `/work-orders/:id/{services,labors,parts}` (solo ADMIN).
- UI: `shared/ui/adaptive-drawer.tsx`, `entity-picker.tsx`, `form-modal.tsx`.

## Criterios de aceptación (borrador)

- Dictar "empieza fichaje en <matrícula>" con una OT abierta y un trabajo pendiente inicia el fichaje del usuario tras un toque; "para fichaje" lo para.
- Dictar mano de obra y material sobre una matrícula genera un borrador con las líneas correctas; al aplicar aparecen en la OT igual que si se hubieran creado a mano.
- Material que no está en inventario se apunta como pendiente (placeholder).
- "Volver a hablar" corrige el borrador sin perder lo ya validado.
- Una acción no permitida al rol se muestra bloqueada y no se aplica.
- Ningún id de otro tenant puede resolverse ni aplicarse (tests de aislamiento).
- Sin IA configurada: los fichajes por voz siguen funcionando (si el STT es el del navegador) y el resto avisa de que falta configurar la IA.
- Juego de 30 frases reales con su resultado esperado como test de regresión del analizador y del prompt.

## Preguntas abiertas

1. Permisos de mecánico/recepción para apuntar MO y material (ver Permisos).
2. ¿Fichaje sin confirmación cuando no hay dudas?
3. STT por defecto: Groq Whisper vs navegador.
4. Retención del borrador (30 días) y si el asistente es feature de plan.
5. ¿Crear OT entra en la v1 o se deja con presupuestos?
