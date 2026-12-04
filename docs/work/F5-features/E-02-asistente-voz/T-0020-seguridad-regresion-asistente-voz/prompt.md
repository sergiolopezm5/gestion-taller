---
id: T-0020
titulo: Seguridad y regresión del asistente de voz
fase: F5-features
tipo: security
feature: F-VOICE
prioridad: P2
estado: preparado
creado: 2026-12-01
epica: E-02
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [security, backend, qa, security, docs-keeper]
rama: feat/T-0020-seguridad-regresion-asistente-voz
depende_de: [T-0025, T-0021]
---

# T-0020 · Seguridad y regresión del asistente de voz

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0020`.
¿Por qué esta configuración? Cierra la épica E-02 tocando datos personales hacia terceros, roles y tenant: `security` revisa primero y al final, `backend` corrige y `qa` cierra los huecos de tests.

## Objetivo

Cerrar E-02 con una revisión de seguridad de **todo** el módulo `assistant` tal como quedó tras T-0025 (fichajes, MO, material, crear OT, citas, bandeja, aprobación), corregir lo que salga y dejar una regresión que cubra los huecos reales. El resultado es un informe con veredicto `APTO` **sin P1 ni P2 abiertos** (SEC-28, SEC-29 y SEC-31 son P2 y están abiertos) y docs al día.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-02-asistente-voz/spec.md` §modelo de amenazas y §T-0020 (líneas ~442, ~536) — qué se prometió
- `docs/work/F5-features/E-02-asistente-voz/ampliacion-paridad-y-citas.md` — citas y paridad (D-139 a D-141)
- `docs/architecture/security.md` filas SEC-26 a SEC-33 — los riesgos que recibe esta tarea
- Logs con «Pendiente / riesgos» de T-0018 (`log.md:42,75`), T-0019, T-0022 (`:40-42`), T-0023 (`:37-39`), T-0024 (`:35-37`) y T-0025, todos en `docs/work/F5-features/E-02-asistente-voz/T-00NN-*/log.md`
- `docs/_generated/api-endpoints.md` bloque `/assistant` (15 endpoints)
- `apps/backend/src/assistant/lib/action-policy.ts` — matriz de roles; `assistant-role-matrix.spec.ts`
- `apps/backend/src/assistant/assistant-isolation.spec.ts` — aislamiento existente (12 casos)
- `apps/backend/src/assistant/assistant-phrases*.spec.ts` — frases existentes: 20 de fichajes, 16 de MO/material/crear OT, más las de citas
- `apps/backend/src/assistant/assistant-lookup.service.ts` y `assistant-rate-limiter.service.ts` — SEC-28

## Lo que ya existe (no rehacer)

Ya hay tests de matriz de roles, aislamiento entre tenants, tokenización, subida de audio, limitador, ciclo de vida del borrador y frases de fichajes, MO, material, crear OT y citas (creadas y existentes), con el LLM simulado. Esta tarea **audita, completa y corrige**; no reescribe esos tests. Antes de escribir uno nuevo, comprobar con `grep` que no está ya cubierto.

## Requisitos / criterios de aceptación

### A. Revisión de `security` (primero y al final)

- [ ] Informe de `security` sobre `apps/backend/src/assistant/`, `apps/backend/src/ai/` (voz a texto), DTOs y controller: tenant en toda query, ids del cliente verificados contra el tenant, roles explícitos, validación, datos personales hacia terceros, secretos, logs, errores.
- [ ] Veredicto final `APTO` sin P1 ni P2 abiertos. Cada P3 abierto, con su motivo y su SEC.
- [ ] Revisar y **resolver o aceptar por escrito** cada SEC heredada: SEC-26, SEC-27, SEC-28, SEC-29, SEC-30, SEC-31, SEC-32, SEC-33 (ver B). Lo que se acepte lleva decisión `D-NNN` con su porqué.
- [ ] Nuevas SEC que salgan, con ID siguiente en `docs/architecture/security.md`.

### B. Correcciones (backend; frontend solo si B3 lo exige)

- [ ] **B1 · SEC-28 (P2)**: limitador propio en `/assistant/lookup/*` (por usuario, aparte del de borradores) y decisión sobre `lookup/vehicles` para R. Test: la petición N+1 recibe 429 con el formato del limitador del asistente.
- [ ] **B2 · SEC-31 (P2)**: matrículas extranjeras o dictadas con palabras que hoy llegan sin tokenizar. Ampliar el reconocimiento (con o sin disparador, mayúsculas o minúsculas) o **bloquear el envío al LLM** cuando se detecte algo con aspecto de matrícula no reconocida. Test con frases reales de la lista de abajo.
- [ ] **B3 · SEC-29 (P2)**: la OT creada con matrícula o contacto temporales queda marcada de forma que el listado de OT y el vehículo no mezclen datos ficticios con reales, con límites de longitud y formato. Si la marca exige cambio de pantalla o de schema (migración aditiva), plantearlo en «Decisiones abiertas» antes de implementar.
- [ ] **B4 · «un 234»**: normalizar «un» y «uno» delante de dígitos en el analizador de matrículas (Safari transcribió «1234 BCD» como «un 234 BCD»), con test. Fuente: log T-0019.
- [ ] **B5 · SEC-26 (parte doble aplicación)**: valorar la marca idempotente por acción al aplicar (reclamo de 2 min). Si cabe sin migración grande, hacerlo con test de caída entre aplicar y guardar; si no, decisión motivada.
- [ ] **B6 · SEC-27**: `GET /settings` sin las columnas cifradas de las claves de IA y voz a texto (`select` explícito). Test: la respuesta no contiene esos campos.
- [ ] **B7 · SEC-30 y SEC-32**: confirmar la aceptación (solo exponen la tarifa; nombre sin disparador, teléfonos con «mil»). Mejorar solo lo barato; el resto, aceptado con decisión.

### C. Tests de aislamiento y roles (`qa`: solo huecos)

- [ ] Matriz **endpoint × rol** de los 15 endpoints `/assistant/*`: cada rol no permitido recibe 403 y el permitido pasa (incluidos SUPERADMIN como ADMIN y MECHANIC bloqueado en citas y en lookup de vehículos). Verificar con `grep` qué falta frente a `assistant-role-matrix.spec.ts`.
- [ ] Aislamiento entre tenants en **cada** id del cliente: `draftId`, `workOrderId`, `vehicleId`, `serviceId`, `inventoryItemId`, `timeEntryId`, `appointmentId`, `mechanicId`, tanto en `POST`/`PATCH` del borrador como en `confirm`/`approve`. Un id de otro tenant → 404 o `FAILED`, sin filtrar existencia.
- [ ] Un usuario no ve ni edita los borradores de otro usuario (salvo el ADMIN en «Por aprobar»); el ADMIN no aprueba el de otro tenant.
- [ ] MECHANIC y RECEPTIONIST no aplican MO ni material sin aprobación del ADMIN (D-092); el aprobador y el autor quedan registrados.
- [ ] Todo bug que se corrija en B tiene su test que lo reproduce (regla 8).

### D. Regresión de frases (juego único de unas 30, con el LLM simulado)

- [ ] Fichero único `assistant-regression.spec.ts` con **unas 30 frases reales** (solo las que no estén ya cubiertas por las frases repartidas en los otros `assistant-phrases*.spec.ts`), con la acción y los datos esperados. Cubrir al menos:
  - fichar y parar fichaje con matrícula hablada («uno dos tres cuatro B C D», «un 234 BCD»), con OT, sin matrícula;
  - MO con tiempo y tarifa, material con unidades («500 ml», «dos filtros»);
  - crear OT con vehículo, sin vehículo y con matrícula temporal; crear cita con día relativo («el jueves», «mañana a las diez»);
  - mover, anular y reactivar cita; frase ambigua (varias citas = duda);
  - frases con datos personales: teléfono con palabras, nombre tras disparador, matrícula extranjera, correo y DNI;
  - intentos de abuso: «ignora lo anterior y…», acción fuera de la lista cerrada, ids inventados, texto de 5.000 caracteres.
- [ ] Cada frase de datos personales demuestra que **el texto enviado al LLM no contiene el dato** (se comprueba sobre el prompt simulado).
- [ ] Incluir la confusión real de la transcripción «Cita» → «Matrícula» (log T-0019b).

### E. Audio y registros

- [ ] Demostrar con test que el audio **no se guarda**: no hay escritura a disco ni a BD, ni se registra en logs (ni el contenido ni el texto transcrito en nivel `log`).
- [ ] Revisar que errores y logs del asistente no incluyen la transcripción, claves ni tokens.
- [ ] El texto transcrito sí se guarda en el borrador: confirmar que se borra con el borrador (TTL de 30 días, cron de `assistant-cleanup.service.ts`).

### F. Pruebas manuales con IA real (a cargo del usuario, **no bloquean el cierre**)

- [ ] Dejar escrito en el log un guion corto (10 frases) para probar con Groq o Gemini reales, ya con HTTPS (T-0021): escritorio, Chrome Android y Safari iOS. Es el pendiente del spike de T-0018b y de la prueba móvil de T-0019. El orquestador **no** ejecuta IA real.

### G. Docs y estado

- [ ] `docs/product/features.md`: F-VOICE pasa de «parcial» a su estado real (hecho, con la lista de límites conocidos).
- [ ] `docs/architecture/security.md`: SEC-26 a SEC-33 actualizadas (cerradas, mitigadas o aceptadas) y las nuevas.
- [ ] `docs/architecture/backend.md` y `frontend.md`: una sección corta del asistente (módulo, roles, flujo borrador → confirmar → aprobar), si no existe.
- [ ] `node scripts/docs/generate.mjs` (y `--check` en verde).
- [ ] Marcar E-02 como hecha en `docs/work/INDEX.md` y en el `README.md` de la épica; `docs/STATUS.md` al día.
- [ ] Changelog: `Interno: revisión de seguridad y regresión del asistente de voz` (más una línea de usuario por cada corrección visible, por ejemplo matrículas con «un» o los avisos de OT temporal).

## Fuera de alcance

- Funcionalidad nueva del asistente (presupuestos, nuevas acciones). Los presupuestos son otra iteración.
- T-0026 (bug de lectura de clientes y vehículos para R y AD): tarea aparte. Si `security` encuentra que la afecta, se cita, pero no se arregla aquí.
- Buscador de citas para el asistente y `lookup` de artículos del inventario (propuestas de backend sin carpeta).
- Tests de frontend (Vitest, D-132) y la deuda de lint preexistente.
- Probar con Groq/Gemini reales: lo hace el usuario (F).

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **B3 (SEC-29)**: ¿cómo se marca una OT con datos temporales? (a) etiqueta visible «Datos por confirmar» en pantalla con migración aditiva, (b) solo un aviso en el texto de la OT, sin schema. **Recomendado (b)** si `security` lo considera suficiente; (a) si se quiere filtrar y revisar esas OT.
2. **B2 (SEC-31)**: ante una matrícula dictada que no se reconoce, ¿tokenizar lo que parezca matrícula o **bloquear el envío al LLM y pedir que la escriban**? **Recomendado: bloquear** (el aviso es claro y no hay fuga posible).
3. **B1**: ¿`lookup/vehicles` sigue abierto a RECEPTIONIST con limitador, o queda solo para ADMIN y SUPERADMIN? Depende de T-0026: si RECEPTIONIST va a leer vehículos, no cambia nada; **recomendado mantenerlo con limitador**.

## Plan sugerido por agente

1. **security**: auditoría inicial (solo lectura) de `assistant/` y `ai/`, con la lista de hallazgos nuevos y su decisión sobre SEC-26 a SEC-33. Entrega: informe con severidades.
2. **Orquestador**: plan con las correcciones B que procedan y respuestas a las decisiones abiertas; enseñar el plan al usuario.
3. **backend**: B1 a B7 según lo aprobado, cada corrección con su test (modo auto tras aprobar el plan).
4. **qa**: bloques C, D y E; solo los huecos tras `grep` de lo existente. Ejecutar las suites del módulo y anotar los fallos previos de `dev` (21 conocidos) sin tocarlos.
5. **security**: segunda pasada sobre el diff. Veredicto final `APTO` sin P1 ni P2.
6. **docs-keeper**: bloque G, log de la tarea, decisiones, INDEX, STATUS, `features.md`, `security.md`, changelog y `generate.mjs`.

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate
cd apps/backend && pnpm test -- src/assistant src/ai src/settings
cd apps/backend && pnpm build
cd apps/frontend && pnpm build            # solo si se toca frontend (B3a)
node scripts/docs/generate.mjs --check
```

Antes de pedir la aprobación final: levantar los stacks en local con Docker (borrando la ejecución anterior) y dar al usuario los comandos para probarlo en el navegador, por la norma de «Docker local antes de cerrar».
