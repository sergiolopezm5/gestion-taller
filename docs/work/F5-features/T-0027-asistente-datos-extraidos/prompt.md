---
id: T-0027
titulo: Backend: datos extraídos de la frase, con su posición en el texto (T-0027a)
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: preparado
creado: 2026-12-04
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security, docs-keeper]
rama: feat/T-0027-asistente-datos-extraidos
depende_de: [T-0028, T-0032]
---

# T-0027a · Backend: datos extraídos de la frase, con su posición en el texto

> La tarea T-0027 se parte en dos (D-223): **esta es la parte de backend** y no tiene pantalla. La pantalla (frase con badges, lista editable y «Parar dictado» que interpreta solo) es `prompt-02.md` (T-0027b) y depende de esta.

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0027` (esta parte; la de pantalla se lanza después con `/ejecutar T-0027` y `prompt-02.md`).
¿Por qué esta configuración? Cambia el contrato del borrador y el esquema del LLM, y toca qué datos del texto llegan a un tercero: revisa `security`.

**Antes de empezar:** T-0028 (hotfix v0.4.1) debe estar mergeada en `dev`; está hecha en su rama y falta el merge. Esta tarea retoca `ai/` y el intérprete, que T-0028 cambió.

## Objetivo

Hoy el borrador guarda la frase y, por cada acción, `input`, `resolved` y `doubts`. No dice **qué trozo de la frase es cada dato**. Para que la pantalla pueda marcar en la frase «lunes», «7958 BDD» o «cambio de aceite» como badges y dejar editar cada uno, el backend tiene que devolver, por cada acción, la lista de **datos extraídos** (`entities`) con su tipo, el campo del borrador al que corresponde, la posición en la frase y su valor actual.

Las posiciones se calculan **en el servidor**, sobre la frase original, y sin enviar nada nuevo a la IA. Este es también el arreglo de fondo de SEC-31 y SEC-32 que prometió D-178.

## Contexto mínimo (leer solo esto)

- `docs/decisions/LOG.md` D-178 (por qué existe esta tarea), D-097 y D-126 (qué ve el LLM), D-141 (fechas calculadas por el backend)
- `docs/architecture/security.md` SEC-31 y SEC-32
- `docs/work/F5-features/E-02-asistente-voz/T-0025-frontend-tarjetas-cita/log.md` — tabla de campos que admite `PATCH` por acción (la lista de datos editables ya existe)
- `docs/work/F5-features/E-03-citas-dia-sin-hora/T-0032-asistente-cita-sin-hora/log.md` — citas sin hora y `scheduledDate`
- `apps/backend/src/assistant/assistant-interpreter.service.ts:145-260` — tokenización, llamada al LLM y `toInterpreted`
- `apps/backend/src/assistant/lib/assistant-actions.parser.ts` — esquema v1 y `reinject` de marcadores
- `apps/backend/src/assistant/lib/spoken-plate.ts`, `spoken-phone.ts`, `spoken-email.ts`, `spoken-date.ts`, `clock-parser.ts` — localizadores deterministas que hoy devuelven el dato pero no la posición
- `apps/backend/src/assistant/lib/assistant-prompt.ts` — instrucciones al LLM
- `apps/backend/src/assistant/assistant-drafts.service.ts:1029-1050` — cómo se serializa el borrador al cliente

## Requisitos / criterios de aceptación

### A. Contrato de `entities` (por acción)

- [ ] Cada acción del borrador (`GET /assistant/drafts/:id`, `POST /assistant/drafts`, `PATCH`, `redictate`, bandeja) incluye `entities`: lista ordenada por posición, sin solapes, con como mucho 20 elementos. Cada elemento:
  - `id` estable (clave de la acción + campo);
  - `kind`: ver el catálogo de abajo;
  - `field`: campo del `resolved` que corrige `PATCH /assistant/drafts/:id` (o `null` si no es editable);
  - `start` y `end`: posición en `draft.transcript` (en caracteres; `null` si es deducido);
  - `source`: `SAID` (aparece en la frase) o `INFERRED` (lo puso el asistente: 1 h por defecto, tarifa, mecánico o hueco propuestos, OT abierta);
  - `label`: valor **actual** en texto legible, tomado de `resolved` en cada lectura (así refleja las ediciones);
  - `status`: `OK`, `DOUBT` (hay una duda abierta sobre ese dato) o `WARNING` (hay aviso).
- [ ] La posición se guarda al interpretar y se mantiene cuando el usuario edita un dato con `PATCH`. Cambia solo `label`. Se recalcula entera al **volver a hablar**, al **corregir el texto** y al **reinterpretar**.
- [ ] El contrato no cambia lo ya existente (`input`, `resolved`, `doubts`, `warnings`): solo añade `entities`. Los clientes antiguos y los borradores ya guardados siguen funcionando: sin posiciones guardadas, `entities` sale con todos los datos como `INFERRED` (sin `start` ni `end`) o vacío (decisión abierta 2).

### B. Catálogo de datos por tipo de acción

Cada `kind` sale solo si el dato existe en la acción. «Campo» es el del `PATCH`.

| Acción | Datos (`kind` → campo) |
|---|---|
| CLOCK_START / CLOCK_STOP | `PLATE` → `workOrderId`; `WORK_ORDER`; `JOB` → `workOrderServiceId` y `workOrderServiceLaborId`; `NOTE` → `notes` (solo en el inicio) |
| ADD_LABOR | `WORK_ORDER` / `PLATE` → `workOrderId`; `JOB` → `serviceId` o `newServiceName`; `DURATION` → `minutes`; `RATE` → `rateSnapshot`; `NOTE` → `note` |
| ADD_MATERIAL | `WORK_ORDER` / `PLATE`; `JOB` → `serviceId`; `MATERIAL` → `inventoryItemId` o `placeholderLabel`; `QUANTITY` → `quantity` y `unit` |
| CREATE_WORK_ORDER | `PLATE` → `vehicleId` o `vehiclePlateText`; `PERSON` → `customerContactName`; `PHONE` → `customerContactPhone`; `JOB` (uno por trabajo) → `jobs` |
| CREATE_APPOINTMENT | `DAY` y `TIME` → `slotId` / `startAt` (o sin hora); `PLATE`; `PERSON`; `PHONE`; `JOB` y `DURATION` por trabajo → `jobs`; `MECHANIC` → `mechanicId`; `NOTE` → `notes` |
| RESCHEDULE_APPOINTMENT | `APPOINTMENT` → `appointmentId` (la cita que se mueve: matrícula, día u hora de origen); `DAY` y `TIME` (los nuevos); `MECHANIC` |
| SET_APPOINTMENT_STATUS | `APPOINTMENT` → `appointmentId`; `STATUS` → `newStatus` («anula», «no se presentó», «reactiva») |
| ADD_APPOINTMENT_JOBS | `APPOINTMENT` → `appointmentId`; `JOB` y `DURATION` → `jobs` |
| ASSIGN_APPOINTMENT_MECHANIC | `APPOINTMENT`; `MECHANIC` → `mechanicId` |

- [ ] Con dos acciones en la misma frase (MO y material, D-098), cada acción lleva **sus** datos. Un mismo trozo (la misma matrícula) puede salir en las dos acciones; la lista de la frase lo deduplica en el frontend, no aquí.
- [ ] Un dato dictado que no se pudo asignar a ningún campo (por ejemplo, un número suelto) **no** se inventa: sigue en `notUnderstood`.

### C. Cómo se localiza cada dato (sin enviar nada nuevo al LLM)

- [ ] **Deterministas, sobre la frase original** (sin IA): matrícula (normalizada, incluye «un 234 BCD» y deletreada), teléfono, correo, día y hora (reutilizan `spoken-date.ts`), duración («tres horas», «media hora»), cantidad y unidad («dos filtros», «500 ml») y estado de la cita. Los localizadores existentes devuelven hoy el valor: se amplían para devolver también `start` y `end`, sin cambiar su resultado actual (los tests existentes siguen pasando).
- [ ] **Texto libre del LLM** (nombre del trabajo, material, nombre del cliente, mecánico, nota): se añade al esquema del LLM un campo opcional `quote` por dato, con el fragmento **literal** de la frase. El backend lo busca en la frase (sin distinguir mayúsculas, tildes ni espacios múltiples) y calcula la posición él mismo. Si no lo encuentra, el dato es `INFERRED` y **nunca** se confía en una posición dada por el LLM.
- [ ] El esquema sigue siendo cerrado y compatible hacia atrás (decisión abierta 1): una respuesta sin `quote` sigue siendo válida. `quote` se valida como el resto: longitud máxima, solo texto, sin marcadores sin reinyectar (`[MATRICULA_n]`, etc.).
- [ ] **Privacidad**: lo que se envía al LLM sigue siendo el texto tokenizado, sin cambios de contenido. Los datos personales (matrícula, teléfono, correo, DNI, nombre) se localizan en local y no dependen de que el LLM devuelva su `quote`. El fragmento con un dato personal que devuelva el LLM se ignora.
- [ ] Los posiciones se calculan sobre la frase **tal como se guarda** (`draft.transcript`), no sobre la normalizada que se envía al LLM. Si la normalización cambia la longitud («uno dos tres cuatro» → «1234»), hay que mapear de vuelta (decisión de diseño que se enseña en el plan).
- [ ] Sin solapes: si dos datos se pisan, gana el más específico (matrícula sobre trabajo) y el otro pasa a `INFERRED`.

### D. Ediciones y coherencia con la acción

- [ ] Tras `PATCH` de cualquier campo, `entities` devuelve el `label` nuevo y la acción se aplica **con el dato editado** (comprobado con test por tipo de dato editable: matrícula/vehículo, OT, trabajo, minutos, tarifa, nota, cantidad, nombre, teléfono, día/hora, mecánico, estado, cita).
- [ ] Si una edición invalida otra (cambiar el mecánico y el hueco deja de valer), el backend ya lo resuelve hoy; `entities` refleja el `status` nuevo (`WARNING`/`DOUBT`) sin trabajo extra.
- [ ] Un borrador que ya no está `OPEN` devuelve las `entities` en solo lectura (igual que hoy sus tarjetas).

### E. Seguridad

- [ ] `security` revisa: el `quote` del LLM no puede introducir marcadores ni datos personales, las posiciones no se aceptan del cliente (el `PATCH` **no** admite `entities`) y no hay lectura de datos de otro tenant (los `label` se calculan con el tenant de la sesión). Actualiza SEC-31 y SEC-32 (D-178).
- [ ] Sin cambios de roles ni de endpoints nuevos; migración solo si la decisión abierta 2 elige columnas.

### Tests y docs

- [ ] Localizadores: posición exacta de matrícula (3 formas dictadas), teléfono, día, hora, duración y cantidad, con frases reales. Incluye «un 234 BCD», «dos filtros de aceite», «el lunes a las 9 de la mañana», «media hora», «500 mililitros».
- [ ] `quote`: encontrado (con tildes y mayúsculas distintas), no encontrado (→ `INFERRED`), duplicado (primera aparición no usada ya) y malicioso (marcador, texto enorme, HTML).
- [ ] Sin falsos positivos de matrícula con referencias de pieza, modelos o neumáticos (frases de D-178).
- [ ] Cada tipo de acción: catálogo de arriba presente; con dos acciones, cada una con las suyas.
- [ ] `PATCH` por tipo de dato → `label` nuevo y acción aplicada con el dato editado.
- [ ] Borrador antiguo sin posiciones: no falla.
- [ ] Docs: `docs/product/features.md` F-VOICE, `docs/architecture/security.md` (SEC-31 y SEC-32), `docs/architecture/backend.md` (contrato de `entities`) y `node scripts/docs/generate.mjs`.
- [ ] Changelog: `Interno: el asistente de voz devuelve los datos extraídos de la frase con su posición (base de los badges editables)`.

## Fuera de alcance

- Cualquier pantalla (T-0027b).
- Buscador de citas y `lookup` de artículos del inventario para R y AD: siguen siendo propuestas de backend aparte. Sin ellos, esos dos datos salen como badge sin control completo.
- Cambiar roles, permisos o el modelo de aprobación (D-092).
- Presupuestos y acciones nuevas.

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **Esquema del LLM**: ¿añadir `quote` como campo opcional dentro de la versión 1, o subir a la versión 2? **Recomendado: opcional dentro de la v1** (una respuesta sin `quote` sigue valiendo y no hay que migrar nada).
2. **Dónde se guardan las posiciones**: (a) dentro del JSON de la acción del borrador, sin migración; (b) columnas nuevas (migración aditiva). **Recomendado (a)**: son derivadas y se recalculan al reinterpretar.

## Plan sugerido por agente

1. **Orquestador**: leer lo anterior, decidir con el usuario las dos decisiones y enseñar el plan, incluido cómo se mapea la posición entre la frase normalizada y la original.
2. **backend**: localizadores con posición, `quote` en el esquema y el parser, `entities` en la serialización, sin tocar el comportamiento actual.
3. **qa**: las pruebas de arriba, con el LLM simulado, y regresión del juego de frases existente (`assistant-phrases*.spec.ts`).
4. **security**: revisión del diff (E).
5. **docs-keeper**: docs, log, decisiones y changelog.

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate
cd apps/backend && pnpm test -- src/assistant src/ai
cd apps/backend && pnpm build
node scripts/docs/generate.mjs --check
```

Antes de pedir la aprobación final, levantar los stacks en local con Docker (borrando la ejecución anterior) y dar al usuario los comandos para probar con una frase real: `GET /assistant/drafts/:id` debe traer `entities` con posiciones que, al recortar `transcript`, dan el trozo esperado.
