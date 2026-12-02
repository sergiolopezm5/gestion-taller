# T-0019a · Log

## 2026-12-02 · Sesión 1

### Decisiones
- Spike en móvil: al final **solo escritorio**. El usuario prefirió no instalar cloudflared. Chrome Android y Safari iOS quedan pendientes hasta tener HTTPS en el taller (T-0021).
- Vitest: el usuario lo aprobó, pero no se pudo instalar porque el almacén de pnpm (`~/Library/pnpm/store/v10`) pertenece a root (EACCES). El usuario decidió **no añadirlo en esta tarea**: sigue previsto para F2. La lógica pura queda en `features/assistant/lib/`, lista para probarse.
- Panel: `AdaptiveDrawer` en móvil y `Sheet` lateral en escritorio, con el mismo cuerpo. `AdaptiveDrawer` siempre es una hoja inferior.
- 429: el tiempo de espera sale de `retryAfterSeconds` en el cuerpo. `ApiError` no guarda cabeceras.

### Spike de `MediaRecorder` y Web Speech (localhost, escritorio)
Página de diagnóstico propia (no está en el repo): `isTypeSupported`, grabación de 5 s a 32 kbps pedidos, primeros bytes y Web Speech.

| | Chrome 158 (macOS) | Safari 17.3 (macOS) |
|---|---|---|
| `audio/webm;codecs=opus` | sí (elegido) | no |
| `audio/mp4` | sí | sí (elegido) |
| `ogg`, `wav`, `mpeg`, `aac` | no | no |
| Firma | `1a 45 df a3` (EBML/webm) | `ftyp iso5` (mp4) |
| Bitrate real | 8–18 kbps (VBR) | ~35 kbps |
| 60 s estimados | 60–140 KB | ~265 KB (muy por debajo de 2 MB) |
| Web Speech | `SpeechRecognition` y `webkitSpeechRecognition` | solo `webkitSpeechRecognition` |
| `processLocally` | existe; `available({langs:['es-ES'],processLocally:true})` → `downloadable` | no existe |
| Dictado es-ES | **falla con `language-not-supported`** si se fuerza `processLocally` sin el paquete | funciona, con resultados provisionales |

Conclusiones:
- Orden de detección: `audio/webm;codecs=opus` → `audio/mp4` → `audio/ogg;codecs=opus` → `audio/webm`. Los dos formatos reales casan con la validación de firma del backend.
- `processLocally` solo si `available()` devuelve `'available'`. Si no, dictado normal, que en Chrome pasa por los servidores de Google, como dice el aviso de privacidad. Se reintenta sin él ante `language-not-supported`. No se llama a `install()`.
- **Pendiente (backend, para T-0020)**: Safari transcribió «1234 BCD» como «un 234 BCD». El analizador de matrículas debería normalizar «un/uno» delante de dígitos. Entra en el juego de 30 frases. La transcripción es editable, así que no bloquea.
- **Pendiente sin verificar**: Chrome Android y Safari iOS (formatos, bitrate y dictado). Se comprueba al desplegar con HTTPS (T-0021).

## Cierre (2026-12-02)

**Resultado:** hecho — frontend del asistente de voz para fichajes. Móvil (Chrome Android, Safari iOS) sin probar hasta HTTPS (T-0021).

**Cambios**
- `apps/frontend/src/features/assistant/{model,api,hooks,lib,components}` — API y query keys (`assistantCapabilities`, `assistantSettings`, `assistantDraft`); `httpRequest` con `FormData` (campo `audio`); grabadora de 60 s con cuenta atrás, audio solo en memoria, micrófono liberado siempre; dictado del navegador es-ES; panel de captura y revisión (tarjeta de fichaje, dudas con `EntityPicker`, acciones bloqueadas con motivo, resto de solo lectura); degradación sin HTTPS, `PLAN`, `AI_CONFIG`, `STT_KEY`; errores 429/413/415/409/403 en español.
- `apps/frontend/src/features/settings/pages/settings-assistant-page.tsx` — Ajustes > Asistente (`/settings/asistente`, solo ADMIN).
- `apps/frontend/src/shared/ui/app-shell/create-action-button.tsx` — lógica del «+» compartida por barra y topbar.
- Shell: `mobile-bottom-nav`, `topbar`, `sidebar`, `private-layout`, `router`, `navigation`, `app-route-meta`; cabecera de OT (`work-order-detail-header`); `http-client`, `query-keys`.
- Docs: `product/features.md` (F-VOICE), `_generated/frontend-map.md`, `architecture/design-system.md`, `architecture/frontend.md`, épica, INDEX, STATUS, decisiones, CHANGELOG.

**Decisiones**
- D-127 a D-132 en `decisions/LOG.md` (spike, dictado, panel, ubicación del micrófono, contexto de OT, Vitest a F2).

**Verificación**
- `pnpm build` OK · `pnpm lint`: 15 errores y 1 aviso, todos previos y fuera de lo tocado.
- Grep de reglas de diseño sobre `features/assistant` vacío.
- qa: LISTO. Corregidos 3 importantes (Corregir texto con acciones aplicadas; borrador huérfano al cerrar con petición en vuelo; recarga tras 409) y los menores.
- Stack Docker local levantado desde cero. El usuario lo revisó y pidió cambios de diseño de los botones; aplicados.

**Pendiente / riesgos**
- Chrome Android y Safari iOS sin probar (necesitan HTTPS, T-0021).
- Safari transcribe «1234 BCD» como «un 234 BCD». T-0020: normalizar «un/uno» delante de dígitos en el analizador de matrículas.
- Sin tests de frontend. Vitest aplazado a F2 (D-132).
- `GET /assistant/settings` no devuelve el proveedor efectivo; se lee de capabilities.
- Siguiente: T-0019b (borrador; afinar con `/nuevo-prompt T-0019b` antes de lanzarla).
