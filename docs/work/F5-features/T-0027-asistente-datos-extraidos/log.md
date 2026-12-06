# T-0027 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-05 · iteración 1 · opus/high (plan)

**Resultado:** hecho en T-0027a (backend): cada acción del borrador devuelve `entities` con la posición de cada dato en la frase. T-0027b (pantalla) sigue `preparado` en `prompt-02.md`.

**Agentes:** backend, qa, security, docs-keeper.

**Cambios** (`apps/backend/src/assistant`)
- `lib/assistant-entities.ts` (nuevo) — `locateSpans` (posiciones al interpretar), `buildEntities` (cálculo en cada lectura), `classifyWarning`.
- `lib/text-fold.ts` (nuevo) — plegado con mapa de índices, `findFolded`.
- `lib/spoken-amount.ts`, `lib/spoken-status.ts` (nuevos) — duraciones, cantidades y verbos de estado.
- `lib/spoken-*.ts` — localizadores `locatePlates`, `locatePhones`, `locateEmails`, `locateDays`, `locateTimes`; funciones existentes sin cambios.
- `lib/assistant-actions.parser.ts`, `lib/assistant-prompt.ts` — `jobs[].quote` y `quotes` opcionales en v1; `QUOTE_MARKER` descarta marcadores en cualquier forma; `looksPersonal` descarta datos personales.
- `assistant-interpreter.service.ts` — `spans` en `InterpretedAction` (también en fichajes sin IA); `safeSpans` (si falla, `{}`); quote fuera de `input`; `LLM_MAX_OUTPUT_TOKENS` 1024 → 1536.
- `assistant-drafts.service.ts` — `spans` en `buildAction`; `patched` en `update`; `spans: {}` si el PATCH cambia `transcript`; `entities` en `toResponse` (sin `spans` ni `patched`); `safeEntities` (si falla, no tumba borrador ni bandeja).
- `lib/appointment-slots.ts`, `assistant-appointment.resolver.ts` — `dayLabel` y `timeLabel` en el hueco.
- `lib/assistant-limits.ts` — `DEFAULT_JOB_WARNING` movido aquí; `jobWarning` exportado.
- `estimations/lib/job-text.ts` — `PHONE_TOKEN` y `DNI_TOKEN` exportados.

**Contrato `entities`** (por acción)
- `{ id: '<clave>.<slot>', kind, field: campo del PATCH o null, start, end: number o null, source: SAID|INFERRED, label: string o null, status: OK|DOUBT|WARNING, edited: boolean }`.
- Orden: SAID por posición, INFERRED al final. Sin solapes. Máx. 20. Sin `spans` guardados → `[]`.
- `kind`: PLATE, WORK_ORDER, JOB, DURATION, RATE, NOTE, MATERIAL, QUANTITY, PERSON, PHONE, DAY, TIME, MECHANIC, APPOINTMENT, STATUS.

**Decisiones**
- D-225 — `quote` opcional en el esquema v1 del LLM; sin `quote` sigue valiendo, sin migración — el LLM aporta pista de búsqueda, nunca posiciones (usuario).
- D-226 — `spans` en el JSON de la acción, sin migración; derivados y recalculados al reinterpretar (usuario).
- D-227 — borrador sin `spans` guardados → `entities: []`; caducan a los 30 días (usuario).
- D-228 — todo se localiza sobre la frase original, sin mapa de vuelta — los localizadores ya trabajan así; un `quote` que solo casa en la normalizada lleva dato personal y se ignora.
- D-229 — `edited` (informativo) y `label` nullable (duda MISSING); límite de salida 1536 — T-0027b necesita la marca y los «Falta…» (usuario).
- D-230 — PATCH que solo cambia `transcript` vacía `spans` (todo INFERRED) — evita posiciones desfasadas; el front no usa ese camino (D-129).
- Sin ADR nuevo.

**Verificación**
- `pnpm build` ✅ · jest `src/assistant src/ai src/estimations`: 55 suites / 2083 tests ✅ (249 nuevos: `text-fold.spec`, `spoken-locate.spec`, `assistant-entities.spec`, `assistant-entities.flow.spec` de punta a punta con LLM simulado, ampliaciones de parser, intérprete y drafts).
- QA: LISTO. Security: APTO; 4 P3 corregidos (marcador del quote en cualquier forma; fallo de localización no tumba borrador ni bandeja; regla del prompt «nombres de clientes»; límite de salida 1536).
- `generate --check` ✅. Docker local recreado: backend arranca, sin migraciones pendientes.
- Manual: prueba con sesión y frase real a cargo del usuario.

**Pendiente / riesgos**
- Formas de día, hora o cantidad no reconocidas salen INFERRED (nunca posición falsa).
- `classifyWarning` depende del texto de los mensajes.
- Matrícula en fichaje, MO o material muestra la etiqueta de la OT.
- Tarifa siempre INFERRED.
- `edited` es informativo; T-0027b decide cómo se muestra.
- Previo, no de T-0027: `digitsHint` (número suelto de 4 cifras) bloquea ADD_MATERIAL aunque haya OT de contexto. Propuesta en STATUS (2f).
- Previo: al volver a dictar, `carryChoices` conserva un valor editado aunque la frase nueva diga otra cifra.
- Siguiente: T-0027b (`prompt-02.md`).

## 2026-12-05 · iteración 2 · opus/high (plan → ejecución) · T-0027b

**Resultado:** hecho T-0027b (frontend): frase con badges, lista de datos editables y «Parar dictado» que interpreta solo. Sin commit ni merge (usuario).

**Agentes:** frontend (maqueta, implementación y 1 vuelta de correcciones), qa (2 vueltas: NO LISTO → LISTO), docs-keeper. Sin security: no toca auth, roles ni backend.

**Cambios** (`apps/frontend`)
- `features/assistant/lib/` (lógica pura, Vitest): `entity-kinds` (15 tipos → token, icono, etiqueta, aria-label), `entity-segments` (trocea la frase con `entities` SAID; sin solapes ni fuera de rango; dedup entre acciones), `entity-fallback` (`fallbackEntities`, `completeEntities`), `entity-groups` (agrupa por acción; primer pendiente con editor; solo lectura sin filas vacías), `entity-doubt` (une dato y duda, incl. `jobs` sin índice), `entity-editable`, `entity-contract.test`, `speech-recognition` (`dictationOutcome`).
- `shared/ui/entity-badge.tsx`: `EntityBadge`, variantes `inline` y `row`.
- `components/`: `transcript-badges` (frase), `entity-list` (acordeón bajo su fila, «Listo», Escape, foco vuelve al badge), `draft-review` (bloque único para panel y bandeja), `entity-editor` y `entity-editors/*` (reutilizan controles y `patch`).
- Las diez `*-action-card.tsx` sin «Editar datos» ni resumen; conservan título, estado, avisos, error y «Buscar de nuevo». `edit-details.tsx` eliminado. `SlotPicker` en Día/Hora; `AppointmentCandidates` en Cita.
- `index.css`, `tailwind.config.js`: `--tag-1…8` (fondo, -foreground, -border; solo valores claros).
- Dictado: `use-browser-dictation` `stopAndCollect` (tope 2,5 s, `lastError`); `use-assistant-flow` `stopDictation`; `mic-controls` «Terminando de escuchar…»; aviso «No he oído nada…» sin pisar un error real.
- Pie del panel: «Descartar» y «Confirmar» en una fila. `review-step`: «Volver a hablar» (Mic) y «Corregir texto» (SquarePen) como iconos en «Has dicho»; motivo debajo si no se puede volver a hablar.

**Decisiones:** D-231 a D-236 (acordeón; tokens y mapa de color; frase completa sin «Ver más»; fallback sin marcar en la frase; filas vacías solo en la lista; pie e iconos). Sin ADR nuevo.

**Verificación**
- Vitest 15 ficheros / 133 tests ✅ · build ✅ · lint 16 previos en ficheros ajenos, 0 nuevos · `generate --check` ✅ · Docker local reconstruido (dev :8080 y TLS) sin borrar datos.
- Manual: el usuario pidió 3 cambios tras probarlo (acordeón, pie, iconos) y los aprobó.
- Fuera del repo: `voiceAiAllowed` activado en los talleres de prueba locales a petición del usuario.

**Pendiente / riesgos**
- Sin prueba en iPhone real del caso sin `onend` (tope 2,5 s).
- Sin tests de componentes (no hay jsdom).
- Tras «Listo», una duda nueva no se abre sola.
- Candidatas de cita fuera de la tarjeta: van en el dato Cita.
- El backend no emite RATE sin tarifa; lo cubre el front (D-235). Propuesta de backend opcional.
- Siguiente: commit y merge (usuario).
