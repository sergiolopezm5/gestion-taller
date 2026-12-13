# T-0063 · Log

## 2026-12-12 · Sesión 1 (Opus 5.5, orquestador)

Rama: `feat/T-0063-ics-seleccion-duplicados`. Código hecho; sin commit (usuario).

### Cambios
- `apps/backend/src/calendar-integrations/calendar-import.service.ts`:
  - `buildRows` añade `importedReason` (SAME, MOVED o LEGACY), `movedFrom` y `possibleDuplicateOf {id, kind, title, startAt, plate}`.
  - `summary.possibleDuplicates`.
  - `uniqueByKey` también para FILE (repetidos dentro del fichero, p. ej. RDATE que coincide con RRULE).
  - `loadImportedIndex`: todas las `importKey` del tenant, agrupadas por UID con `lastIndexOf('@')`.
  - `loadDuplicateFinder`: ±15 min, o el mismo día local si es de todo el día; misma matrícula normalizada o mismo título normalizado. Excluye citas CANCELLED y NO_SHOW y eventos con source ICLOUD.
  - `apply` vuelve a comprobar la clave y el movido con `matchImported`; lo que coincide se cuenta como `skipped`.
- `dto/calendar-import.dto.ts`: `isRecurring?: boolean` opcional en `CalendarImportRowDto`.
- Frontend `features/calendarIntegrations`:
  - `model/import-rows.ts`: `checked` en el estado; `SKIP` y «No importar» desaparecen; nuevas `isSelectable` y `withChecked`; `toApplyRow` envía solo las marcadas y `isRecurring`.
  - `model/types.ts`: campos nuevos.
  - `components/import-review-dialog.tsx`: casilla por fila (también en móvil); filtros Nuevos, Citas, Eventos, Sin marcar, Posibles duplicados y Ya en la agenda; «Seleccionar todo» y cambio de tipo en bloque sobre lo visible; avisos «Posible duplicado de <título> (<fecha hora>, <matrícula>)» y «Cambió la hora · antes: …»; botón «Importar N seleccionados».

### Tests (regla 8)
- `calendar-import.service.spec.ts`: findMany en memoria que filtra por tenant. 7 nuevos: segunda importación, movido, recurrente no movido, cita manual con la misma matrícula, fuera de margen, repetido en el fichero (RDATE que coincide con RRULE), aislamiento entre tenants.
- `model/import-rows.test.ts` (nuevo): primer test de front de la feature (8 nuevos).

### Verificación
- `pnpm test -- calendar-integrations`: 3 suites, 17 tests ✅.
- Front: vitest 69 ficheros, 601 tests ✅; `node --test` 7 ✅. `pnpm build` de front y back ✅.
- Lint front: 13 problemas previos ajenos, idénticos en dev; ninguno en calendarIntegrations. `eslint` sin `--fix` sobre el módulo: solo avisos de Prettier previos (el módulo usa 120 columnas).
- Suite completa de back: 3195 ✅ con los 21 fallos previos (customers ×2, vehicles ×2, capacity, tenant-isolation), idénticos en dev.
- `generate --check` ✅ tras regenerar `frontend-map.md`.
- Docker local levantado con `.ics` de prueba. Prueba manual pendiente del usuario.

### Decisiones
- D-370 · arquitectura · sin columna `importUid`: se cargan las `importKey` del tenant y el UID se separa en memoria con `lastIndexOf('@')`. Por qué: `LIKE 'uid@%'` no usa el índice único con la collation por defecto, un OR con miles de UID sería enorme y el volumen por taller es pequeño. Revisar si las importaciones crecen mucho.
- D-371 · producto · «movido» = mismo UID, otra hora y evento no recurrente, eligiendo la importación más cercana; en `apply` solo se aplica si el cliente envía `isRecurring: false`. Por qué: las ocurrencias de una serie comparten UID y sin el dato no se distinguen; un cliente antiguo no pierde importaciones legítimas.
- D-372 · producto · la huella de posible duplicado mira citas (menos CANCELLED y NO_SHOW) y eventos INTERNAL, también los manuales. Margen ±15 min (o mismo día local si es de todo el día); misma matrícula o mismo título normalizado. El posible duplicado sale desmarcado pero se puede marcar. Por qué: las copias ICLOUD de la sincronización antigua se borran al importar y las citas anuladas no ocupan agenda; avisar sin bloquear evita perder citas legítimas.

### Cierre (2026-12-12)

**Resultado:** hecho (código y tests verificados; prueba manual del usuario pendiente)

**Decisiones:** D-370, D-371, D-372 (ver arriba). Origen T-0063.

**Changelog**
- 2026-12-12 · T-0063 · F-CAL · Importar calendario: eliges con una casilla qué eventos importar y se detectan los ya importados, los movidos y los que ya tenías en la agenda.

**Pendiente / riesgos**
- Usuario: prueba manual de la importación en Docker local con el `.ics` de prueba.
- Riesgo: no se actualiza la cita importada cuando el evento cambia (fuera de alcance: solo se detecta).
- Riesgo: el movido dentro de una serie recurrente (excepción con master) no se detecta.
