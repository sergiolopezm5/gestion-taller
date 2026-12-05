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
