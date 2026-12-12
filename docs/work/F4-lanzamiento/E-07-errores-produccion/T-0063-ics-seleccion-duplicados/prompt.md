---
id: T-0063
titulo: Importar ICS — elegir con casillas qué se importa y detectar duplicados de forma robusta
fase: F4-lanzamiento
tipo: feature
feature: F-CAL
prioridad: P2
estado: preparado
creado: 2026-12-12
epica: E-07
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [backend, frontend, qa]
rama: feat/T-0063-ics-seleccion-duplicados
depende_de: []
---

# T-0063 · Importar ICS: selección explícita y duplicados robustos

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0063`.
¿Por qué esta configuración? Full-stack sin schema obligatorio; las reglas de duplicado necesitan cuidado.

## Objetivo

Al importar un `.ics`, el usuario elige con una casilla qué eventos entran. Al reimportar el mismo calendario con eventos nuevos, solo entran los nuevos. Hoy ya se evitan los duplicados por `importKey = uid@inicioISO`, pero quedan huecos:
- las casillas solo sirven para cambiar el tipo en bloque;
- un evento movido de hora se vuelve a importar;
- no se cruza con citas creadas a mano;
- con un fichero, no se quitan los repetidos dentro del propio fichero.

Es preventivo: no se han visto duplicados reales (D-365).

## Contexto mínimo (leer solo esto)

- `apps/backend/src/calendar-integrations/calendar-import.service.ts:81-107,140-247,254-402` — `preview`, deduplicado solo con iCloud (148-152), `buildRows` (`alreadyImported` por clave y legado ±14 h), `apply` (salta claves existentes y P2002).
- `apps/backend/src/calendar-integrations/lib/ics-parser.ts:107-188` — `key = uid@startISO` (l.159), recurrencias y RECURRENCE-ID, eventos sin UID descartados.
- `apps/backend/prisma/schema.prisma:702,716,819,830` — `importKey` y `@@unique([tenantId, importKey])` en `Appointment` y `AgendaEvent`.
- `apps/backend/src/calendar-integrations/calendar-import.service.spec.ts` y `lib/ics-parser.spec.ts` — tests existentes.
- `apps/frontend/src/features/calendarIntegrations/components/import-review-dialog.tsx` (lotes de 500, l.127-155) y `model/import-rows.ts:41-101` (`initialRowState` y `toApplyRow`: se importa todo lo que no sea SKIP).
- `apps/frontend/src/features/calendarIntegrations/components/calendar-migration-panel.tsx` — pasos de la importación.

## Requisitos / criterios de aceptación

- [ ] La casilla de cada fila decide si se importa. El botón dice «Importar N seleccionados» y se desactiva con 0. El cambio de tipo en bloque sigue como acción aparte sobre los seleccionados; «No importar» deja de ser un tipo y pasa a ser desmarcar.
- [ ] Por defecto:
  - los nuevos van marcados;
  - los ya importados, desmarcados y sin poder marcarse, con «Ya en la agenda»;
  - los posibles duplicados, desmarcados con el aviso «Posible duplicado de <título> (<fecha hora>, <matrícula>)», y el usuario puede marcarlos.
- [ ] «Seleccionar todo» respeta el filtro activo y nunca marca los ya importados.
- [ ] Detección en `buildRows` (consultas con `tenantId` del JWT, regla 1):
  1. clave exacta, como hoy;
  2. mismo UID, evento no recurrente y otra hora → ya importado («cambió la hora», con la hora antigua visible), buscando `importKey` con prefijo `uid@`. Si con el prefijo no hay índice suficiente, añadir una columna `importUid` aditiva con relleno desde `importKey` y su índice;
  3. huella contra citas y eventos de agenda existentes, también los manuales: inicio a ±15 min y misma matrícula normalizada o mismo título normalizado (minúsculas, sin acentos ni espacios dobles) → `possibleDuplicateOf: { id, kind, title, startAt, plate }`;
  4. con fichero, se quitan los repetidos por clave, como con iCloud.
- [ ] `apply` vuelve a comprobar 1 y 2 en el servidor y los cuenta como «Ya estaban».
- [ ] Tests backend:
  - segunda importación con eventos nuevos → solo entran los nuevos;
  - evento movido → ya importado;
  - cita manual en la misma hora con la misma matrícula → posible duplicado;
  - evento repetido dentro del fichero → una fila;
  - aislamiento entre tenants en la huella.
- [ ] Tests frontend (los primeros de la feature): `import-rows.ts` (estado inicial por tipo de fila, `toApplyRow` solo con los marcados).
- [ ] Docs: `docs/product/features.md` (F-CAL) y `docs/_generated` si cambian el DTO o el schema.
- [ ] Changelog (Mejorado): «Importar calendario: eliges con una casilla qué eventos importar y se detectan los ya importados, los movidos y los que ya tenías en la agenda.»

## Fuera de alcance

- Actualizar una cita ya importada con los cambios del evento (solo se detecta).
- Sincronización periódica (retirada a `legacy/`).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna (D-365). Si la columna `importUid` hace falta, anotarlo como decisión de la tarea.

## Plan sugerido por agente

1. **backend**: detección 2 a 4, campos nuevos de la vista previa y nueva comprobación en `apply`.
2. **frontend**: selección con casillas, avisos y botón.
3. **qa**: tests de back y front.

## Verificación

```bash
cd apps/backend && pnpm exec prisma generate && pnpm build && pnpm test -- calendar-integrations
npx eslint src/calendar-integrations   # sin --fix
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local: importar un .ics, añadir 2 eventos y mover 1 en el fichero, reimportar → solo 2 nuevos marcados, el movido como «Ya en la agenda»
```
