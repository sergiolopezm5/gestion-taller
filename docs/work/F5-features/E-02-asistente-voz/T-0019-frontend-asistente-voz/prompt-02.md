---
id: T-0019b
titulo: Frontend del asistente de voz: acciones con IA y bandeja de aprobación
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: preparado
creado: 2026-12-01
epica: E-02
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend]
rama: feat/T-0019b-frontend-asistente-ia
depende_de: [T-0018b, T-0019a]
---

# T-0019b · Frontend del asistente de voz: acciones con IA y bandeja de aprobación

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0019b`.
¿Por qué esta configuración? Una sola capa y el panel, el hook de flujo y la API ya existen desde T-0019a; lo nuevo son tarjetas y una pantalla. Esfuerzo alto por la cantidad de estados (rol, plan, aprobación, fallos) y modo plan para aprobar la estructura de la bandeja antes de escribir.

## Objetivo

Completar el asistente en pantalla. Dentro del panel: tarjetas editables de **mano de obra, material y crear OT**, y "Volver a hablar" para corregir el borrador sin perder lo elegido. Según el rol, el botón dice **Confirmar** (se aplica) o **Enviar a aprobar** (queda pendiente). Fuera del panel: una pantalla `/asistente` con "Mis borradores" y, para ADMIN, "Por aprobar", donde un ADMIN corrige, aprueba o rechaza con motivo, con un contador visible en el menú.

## Contexto mínimo (leer solo esto)

- `docs/architecture/design-system.md` y `docs/architecture/frontend.md` (reglas 4 y 5 de `CLAUDE.md`: tokens, primitivas compartidas, `query-keys.ts`, `httpRequest()`)
- `docs/work/F5-features/E-02-asistente-voz/spec.md`: §Acciones v1, §Matriz de roles por acción, §Resolución (Trabajo y Material), §Entidad de borrador (estados y reintento), §"Volver a hablar" y §T-0019b
- `docs/work/F5-features/E-02-asistente-voz/T-0019-frontend-asistente-voz/log.md` — lo que dejó T-0019a (decisiones D-127 a D-132, qué queda pendiente)
- `apps/frontend/src/features/assistant/hooks/use-assistant-flow.ts` (flujo captura → revisión → resultado; `run` con recuperación en 409/404), `components/action-list.tsx` y `read-only-action-card.tsx` (**aquí se sustituye** la tarjeta de solo lectura), `components/panel-footer.tsx` (Confirmar/Corregir/Descartar), `lib/draft-rules.ts` (`canConfirm`, etiquetas) y `components/doubt-picker.tsx`
- `apps/frontend/src/features/assistant/model/types.ts` y `api/assistant-api.ts` — `UpdateDraftInput.actions[].resolved` es `Record<string, string>`: hay que ampliarlo (números, booleanos y `jobs`); faltan en la API `redictate`, listar, aprobar y rechazar
- Contrato real del backend: `apps/backend/src/assistant/dto/assistant.dto.ts` (`ResolvedPatchDto`, `UpdateDraftDto`, `RedictateDraftDto`, `ListDraftsQueryDto`, `RejectDraftDto`) y `assistant-resolver.service.ts` — qué pone `resolved` en cada acción: mano de obra `:565-640` (`serviceId`/`serviceName` o `newServiceName`, `name`, `minutes`), material `:745-830` (`inventoryItemId`/`materialLabel`, `isPlaceholder`/`placeholderLabel`, `quantity`, `unit`, `unitConfirmed`) y crear OT `:915-965` (`vehicleId`/`vehicleLabel`, `services[{name, estimatedMinutes}]`, `notes`, `jobsEdited`)
- `apps/frontend/src/shared/api/query-keys.ts:155`, `shared/ui/app-shell/navigation.ts` (menú; hay `components/ui/badge-number.tsx` para el contador), `components/ui/tabs.tsx` y `app/router.tsx` (cómo se protegen rutas con `RequireRole`)
- `docs/_generated/api-endpoints.md` §`/assistant` (roles de cada ruta)

## Requisitos / criterios de aceptación

**Tarjetas de acción** (sustituyen a `ReadOnlyActionCard`; solo tokens y primitivas)
- [ ] **Mano de obra** (`ADD_LABOR`): OT, trabajo elegido o "Se creará el trabajo «embrague»", minutos editables (`DurationInput`) y aviso de a qué campo van. Dudas de trabajo con `EntityPicker`; el cambio envía `PATCH` de `resolved` (`serviceId`, `newServiceName`, `minutes`)
- [ ] **Material** (`ADD_MATERIAL`): artículo del inventario o **"Pendiente de pedir"** bien visible si es placeholder (con su etiqueta editable), cantidad y unidad editables, y la duda de unidad (la del material frente a la dicha). Dudas de artículo con las opciones del backend (máx. 5)
- [ ] **Crear OT** (`CREATE_WORK_ORDER`): vehículo (matrícula y modelo; duda si hay varios; si no existe, el motivo de bloqueo con enlace a dar de alta el vehículo), lista de trabajos con nombre y minutos editables, añadir o quitar trabajos (1 a 10) y los avisos (p. ej. "ya tiene una OT abierta")
- [ ] Cada edición valida en cliente lo mismo que el backend (rangos de minutos 1-2.400, cantidad 0,001-9.999 con 3 decimales, texto de una línea ≤ 120) y manda solo lo corregido con la `revision` actual
- [ ] Estados `FAILED` (con el motivo y botón Reintentar), `APPLIED` (con enlace a la OT creada o afectada), `PENDING_APPROVAL` y `REJECTED` (con el motivo de rechazo)
- [ ] Acciones `BLOCKED` con el motivo (rol, plan, falta IA, OT sin abierta); ningún tipo desconocido rompe la pantalla (cae a una tarjeta genérica)

**Confirmar frente a Enviar a aprobar**
- [ ] El texto del botón principal sale de `capabilities.actions[tipo].mode`: `TAP` → "Confirmar", `APPROVAL` → "Enviar a aprobar". Tras enviar, el panel explica que queda pendiente de un administrador y dónde seguirlo (`/asistente`)
- [ ] Un ADMIN o SUPERADMIN confirma y se aplica directamente, sin bandeja
- [ ] Un fichaje sigue pidiendo siempre el toque de confirmación (D-088)

**"Volver a hablar"**
- [ ] En la revisión (borrador `OPEN`), botón para dictar o escribir una corrección: llama a `POST /assistant/drafts/:id/redictate` con `revision` y `text` o `audio` (reutiliza la grabadora y el dictado de T-0019a). Se muestra el borrador corregido conservando lo que el usuario ya eligió, y no se vuelve a pedir nada resuelto
- [ ] Deshabilitado con acciones ya aplicadas (como "Corregir texto") y con los mismos mensajes de error (429, 413, 415, 409). Sin la feature de plan o sin IA, el motivo de `capabilities` y no un fallo genérico

**Bandeja `/asistente`** (ruta nueva, todos los roles; entrada en el menú y título de ruta)
- [ ] Pestaña **Mis borradores**: lista paginada (`scope=mine`, filtro por estado) con fecha, resumen de acciones y estado. Abrir uno `OPEN` lo retoma en el panel; los demás se ven en solo lectura. Descartar los `OPEN` y `PENDING_APPROVAL` propios
- [ ] Pestaña **Por aprobar**, **solo ADMIN y SUPERADMIN** (`scope=approval`; el resto no la ve ni puede abrir la URL, el backend responde 403): cada borrador con autor, rol, transcripción y tarjetas. El ADMIN puede **corregir** (mismas tarjetas, `PATCH`), **Aprobar** (se aplica con su identidad) o **Rechazar** con motivo opcional (≤ 300)
- [ ] Contador de pendientes en el menú, solo para ADMIN y SUPERADMIN, sin sondear de forma agresiva (consulta ligera con `pageSize=1` y reintento al volver a la pestaña, no cada segundo). Tras aprobar o rechazar se invalidan la lista, el contador y, si se aplicó, las consultas de la OT afectada
- [ ] Un borrador que ya no existe (404), que otra persona está aplicando (409) o que caducó se recarga o se retira de la lista con un mensaje claro, sin pantalla de error
- [ ] Estados de carga, vacío ("No hay nada pendiente") y error con los componentes compartidos; usable en móvil con una mano

**Calidad**
- [ ] Solo tokens semánticos y primitivas (`DurationInput`, `EntityPicker`, `FormModal`, `Tabs`, `states`): sin colores de paleta, hex, `text-[Npx]` ni elementos nativos con primitiva
- [ ] `pnpm build` en verde y `pnpm lint` sin errores nuevos en los ficheros de la feature (los 15 preexistentes siguen fuera)
- [ ] La lógica pura nueva (qué botón toca, validación de ediciones, construcción del `PATCH`) en `features/assistant/lib/`, lista para probarse cuando haya Vitest (D-132); no se añade runner en esta tarea
- [ ] Docs: `node scripts/docs/generate.mjs` (frontend-map), fila F-VOICE de `features.md` y `architecture/frontend.md` si hay patrón nuevo
- [ ] Changelog: Nuevo: el asistente de voz apunta mano de obra, material y órdenes de trabajo; lo que dicta un mecánico lo aprueba un administrador

## Fuera de alcance

- Cambios en el backend (si algo falta, se anota y se propone tarea) y la revisión de `security` y el juego de 30 frases (T-0020)
- Normalizar "un/uno" delante de dígitos en el analizador de matrículas (pendiente de backend para T-0020)
- Pruebas en Chrome Android y Safari iOS (esperan a HTTPS, T-0021) y Vitest (F2)
- Presupuestos, citas, altas de cliente o vehículo y fichar a otro mecánico

## Decisiones abiertas (preguntar al usuario antes de implementar)

- **Dónde va la entrada del menú**: por defecto, un elemento "Asistente" en la barra lateral (con el contador para ADMIN) y, en móvil, acceso desde el propio panel y desde Ajustes. Si prefieres otra ubicación (p. ej. dentro del menú de usuario), se cambia en el plan
- **Pruebas con datos reales**: para ver las tarjetas de IA con el stack local hace falta una clave de Groq (o de Gemini) y la feature `voiceAi` activada con `pnpm tenant:features --voice-ai on`. Si no hay clave, se prueba con borradores creados a mano en la base de datos de pruebas y queda anotado

## Plan sugerido por agente

1. **frontend**, en este orden: ampliar tipos, API y query keys (`redictate`, listar, aprobar, rechazar y `PATCH` completo) → lógica pura en `lib/` (botón según modo, validaciones, construcción del `PATCH`) → tarjetas de mano de obra, material y crear OT → `Confirmar`/`Enviar a aprobar` y el estado pendiente en el panel → "Volver a hablar" → página `/asistente` con sus dos pestañas y el contador del menú → docs
2. Probar contra el stack local, como en T-0019a: como MECHANIC (envía a aprobar), como ADMIN (aprueba y ve la línea en la OT), como RECEPTIONIST (crea OT; no ve "Por aprobar"), con la feature desactivada (mensajes) y con un `FAILED` provocado (OT facturada entre el dictado y la aprobación)

## Verificación

```bash
cd apps/frontend
pnpm build
pnpm lint
cd ../.. && node scripts/docs/generate.mjs --check
# Manual con el stack local y `pnpm tenant:features --tenant <id> --voice-ai on`:
# 1) MECHANIC dicta "dos horas de mano de obra y 4 litros de aceite 5W30 a la <matrícula>" → Enviar a aprobar → queda pendiente
# 2) ADMIN abre /asistente > Por aprobar, corrige la cantidad y aprueba → la línea aparece en la OT
# 3) ADMIN rechaza otro con motivo → el mecánico ve "Rechazado" y el motivo en Mis borradores
# 4) RECEPTIONIST crea una OT por voz y no ve la pestaña "Por aprobar"; MECHANIC y ADMINISTRATION la ven bloqueada con el motivo
# 5) "Volver a hablar" corrige un minuto o una cantidad sin perder el material elegido
```
