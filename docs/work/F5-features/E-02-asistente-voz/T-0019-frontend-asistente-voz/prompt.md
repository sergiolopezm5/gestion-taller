---
id: T-0019a
titulo: Frontend del asistente de voz: grabadora, borrador y fichajes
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
rama: feat/T-0019a-frontend-asistente-grabadora
depende_de: [T-0018a, T-0018b]
---

# T-0019a · Frontend del asistente de voz: grabadora, borrador y fichajes

## Cómo lanzarlo

`claude --model sonnet --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0019a`.
¿Por qué esta configuración? Una sola capa, con el backend ya cerrado y un diseño detallado: basta Sonnet; esfuerzo alto por el spike de navegadores y el sistema de diseño, y modo plan para aprobar la estructura de pantallas antes de escribir.

## Objetivo

Que cualquier usuario pueda **fichar y parar por voz o por texto**. Un botón de micrófono (barra superior, flotante en móvil y dentro de la ficha de OT) abre un panel: se graba hasta 60 s o se escribe, se ve la transcripción, aparece una tarjeta con la acción resuelta ("Empezar fichaje · 1234 BCD · Cambio de embrague") y un toque la confirma. Además, el ADMIN configura el asistente en Ajustes. Mano de obra, material, crear OT, "Volver a hablar" y la bandeja de aprobación son de T-0019b: aquí cualquier acción que no sea un fichaje se muestra **de solo lectura**, sin romper.

## Contexto mínimo (leer solo esto)

- `docs/architecture/design-system.md` y `docs/architecture/frontend.md`. Reglas duras de `CLAUDE.md` n.º 4 y 5: solo tokens y componentes compartidos; claves en `query-keys.ts`; peticiones con `httpRequest()`
- `docs/work/F5-features/E-02-asistente-voz/spec.md`: §Flujo, §Sin IA o sin la feature de plan (tabla "Qué ve cada rol" y aviso de privacidad), §Proveedores de voz a texto (formatos y límites), §Entidad de borrador (estados de acción) y §T-0019a
- `docs/_generated/api-endpoints.md` §`/assistant` (13 rutas) y los tipos reales en `apps/backend/src/assistant/lib/assistant.types.ts` (acción, duda, parche) y `dto/assistant.dto.ts`
- `apps/backend/src/assistant/assistant-drafts.service.ts:988` (`toResponse`: forma exacta del borrador con `actions`, `notice`, `notUnderstood`, `revision`) y `assistant-settings.service.ts:87` (`getCapabilities`: `enabled`, `voiceAiAllowed`, `stt.effective`, `missing`, `actions[tipo] = { mode: TAP|APPROVAL|BLOCKED, reason }`)
- `apps/frontend/src/shared/api/http-client.ts:19-70` — **solo envía JSON** (`JSON.stringify` y `Content-Type` fijo): hay que admitir `FormData` para el audio sin romper nada
- `apps/frontend/src/shared/ui/adaptive-drawer.tsx`, `entity-picker.tsx` y `shared/ui/states.tsx` — primitivas para el panel, las dudas y los estados
- `apps/frontend/src/shared/ui/app-shell/topbar.tsx`, `navigation.ts:72` (entrada "Estimación con IA") y `shared/config/app-route-meta.ts:126`; `app/router.tsx:320` (ruta `settings/ia`)
- `apps/frontend/src/features/estimations/components/ai-settings-manager.tsx` y `features/settings/pages/settings-ai-page.tsx` — patrón de la página de ajustes de IA (clave enmascarada, probar)
- `apps/frontend/src/features/workOrders/pages/work-order-detail-page.tsx` — dónde va el botón con la OT fijada; `features/timeEntries/api/time-entries-api.ts` para invalidar tras fichar

## Requisitos / criterios de aceptación

**Spike (primero, anotado en el `log.md`)**
- [ ] Qué formato graba `MediaRecorder` en Chrome de escritorio, Chrome Android y Safari (macOS e iOS) y a qué bitrate; qué `mimeType` acepta el backend (`webm`, `mp4`, `m4a`, `ogg`, `wav`, `mpeg`); y cuándo existe `webkitSpeechRecognition`/`SpeechRecognition` y `processLocally`. Con el resultado se fija la detección de formato
- [ ] Solo se prueba en los dispositivos que el contexto seguro permita (ver "Decisiones abiertas"); lo que no se pueda probar queda anotado como pendiente, no como hecho

**Cliente y datos** (`features/assistant/{api,components,hooks,lib,model,pages}`)
- [ ] `httpRequest` admite `FormData` (sin `Content-Type` manual ni `JSON.stringify`) sin cambiar el comportamiento actual; test o comprobación manual de que el resto de peticiones no cambia
- [ ] Tipos y API del asistente (`capabilities`, `settings` + `test`, `drafts`: crear con texto o audio, ver, corregir `resolved`, confirmar, descartar) y claves en `shared/api/query-keys.ts`
- [ ] Hook de grabación: máximo 60 s con cuenta atrás visible, parar y cancelar, `mimeType` detectado, permisos denegados y micrófono ocupado con mensaje claro, y **sin guardar el audio en ningún sitio** (memoria; se descarta al enviar o cancelar). Libera el micrófono al cerrar el panel
- [ ] Dictado del navegador (Web Speech, `es-ES`, `processLocally` si existe): el texto va como `{ text, source: 'VOICE_BROWSER' }`; se muestra mientras se dicta y es editable antes de enviar

**Panel del asistente**
- [ ] Botón de micrófono en la barra superior (escritorio), flotante en móvil sin tapar la navegación inferior, y en la ficha de OT con `contextWorkOrderId`. Solo visible si `capabilities.enabled`; oculto del todo si el ADMIN lo desactivó
- [ ] `AdaptiveDrawer` con: micrófono o campo de texto (siempre hay texto), transcripción editable, tarjetas de acción y pie con Confirmar y Descartar. Estados de carga, vacío y error con los componentes compartidos
- [ ] Tarjeta de fichaje: `CLOCK_START` (matrícula, OT y trabajo resueltos, avisos como "Se parará el fichaje de la 5678 FGH", coincidencia parcial resaltada) y `CLOCK_STOP`. **Siempre un toque de confirmación** (D-088). Tras aplicar se invalidan las consultas de fichajes y "Mis trabajos"
- [ ] Dudas (`doubts`) con `EntityPicker`: elegir OT o trabajo envía el `PATCH` de `resolved`; no se puede confirmar con acciones `NEEDS_INPUT`. Acciones `BLOCKED` con el motivo y sin botón; si todas lo están, no hay Confirmar
- [ ] `notice` y `notUnderstood` visibles; las acciones que no son fichajes se muestran de solo lectura con su estado (sin romper ante tipos de T-0019b)
- [ ] Errores de la API en español y sin textos técnicos: 429 con el tiempo de espera (`Retry-After`), 413, 415, 403 (asistente desactivado) y 409 ("Otra persona está aplicando este borrador")

**Degradación según el entorno** (tabla "Qué ve cada rol" del spec)
- [ ] Sin contexto seguro (`window.isSecureContext === false`, salvo `localhost`): sin micrófono, solo texto y "El micrófono necesita conexión segura". Sin Web Speech y STT = Navegador: sin micrófono y el motivo
- [ ] `missing: PLAN`, `AI_CONFIG` o `STT_KEY`: el mensaje que dice qué falta y, solo para ADMIN, enlace a Ajustes. El STT de nube sin clave **no se sustituye solo por el navegador**
- [ ] Con STT de nube efectivo se sube el audio (`multipart`, campo `audio`); con navegador se envía el texto

**Ajustes > Asistente** (`/settings/asistente`, solo ADMIN; entrada en el menú de Ajustes y título de ruta)
- [ ] Interruptor, proveedor de STT (el efectivo preseleccionado visible; los de nube desactivados con "No incluido en tu plan" si `voiceAiAllowed` es falso), modelo, clave enmascarada (últimos 4), botón "Probar" y el **aviso de privacidad** del spec siempre visible, sin aceptación obligatoria. Enlace "Cómo se usa tu voz" bajo el micrófono la primera vez
- [ ] Un mecánico, recepción o administración no ve esta página ni su enlace (guard de rol como el resto de ajustes)

**Calidad**
- [ ] Solo tokens semánticos y primitivas compartidas: sin colores de paleta, hex, `text-[Npx]` ni elementos nativos con primitiva (regla 4)
- [ ] Móvil primero: panel usable con una mano y botones grandes (manos sucias), y escritorio coherente
- [ ] `pnpm build` en verde y `pnpm lint` **sin errores nuevos** en los ficheros de la feature (hay 16 preexistentes en otros sitios)
- [ ] Docs: `node scripts/docs/generate.mjs` (frontend-map) y fila F-VOICE de `features.md`
- [ ] Changelog: Nuevo: el asistente de voz permite fichar y parar hablando o escribiendo (en producción, con HTTPS)

## Fuera de alcance

- Tarjetas de mano de obra, material y crear OT, "Volver a hablar", "Enviar a aprobar", la bandeja `/asistente` y la aprobación (T-0019b)
- Cambios en el backend (si el spike descubre que falta algo, se anota y se propone tarea; no se toca) y la revisión de `security` (T-0020)
- HTTPS del taller (T-0021) y Whisper local

## Decisiones abiertas (preguntar al usuario antes de implementar)

- **Pruebas en móvil**: el micrófono solo funciona en contexto seguro, y un móvil en la red local con `http://` no lo es. Para probar Safari iOS y Chrome Android hace falta HTTPS (T-0021) o un túnel temporal (p. ej. un túnel HTTPS al servidor de desarrollo). Sin ello, el spike y la prueba manual se limitan al escritorio y lo demás queda como pendiente verificado al desplegar con HTTPS
- **Tests del frontend**: `apps/frontend` no tiene runner (`package.json` sin Vitest; el roadmap lo prevé en F2). ¿Se añade Vitest mínimo para la lógica pura de la feature (detección de formato, reglas de qué se puede confirmar, mapeo de errores) o se verifica solo con `pnpm build` y a mano?

## Plan sugerido por agente

1. **frontend**, en este orden: spike y detección de formato → `httpRequest` con `FormData` → tipos, API y query keys → hook de grabación y dictado → panel y tarjetas de fichaje con dudas → degradación y errores → Ajustes > Asistente → botones (barra superior, flotante, ficha de OT) → docs
2. Cada paso se prueba contra el backend local (`docker-compose up` con el stack actual) como en T-0018a: texto, audio sin clave, sin feature y sin HTTPS

## Verificación

```bash
cd apps/frontend
pnpm build
pnpm lint
cd ../.. && node scripts/docs/generate.mjs --check
# Manual con el stack local: fichar y parar por texto; matrícula con varias OT (duda);
# audio con STT sin clave (mensaje); sin HTTPS (solo texto); /settings/asistente como ADMIN y como MECHANIC (403/oculto)
```
