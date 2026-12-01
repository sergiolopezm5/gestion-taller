---
id: T-0018b
titulo: Backend del asistente de voz: IA, voz a texto y plan
fase: F5-features
tipo: feature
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
agentes: [backend, qa, security]
rama: feat/T-0018b-backend-asistente-ia
depende_de: [T-0018a]
---

# T-0018b · Backend del asistente de voz: IA, voz a texto y plan

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0018b`.
¿Por qué esta configuración? Integración externa nueva (audio y LLM hacia terceros), datos personales y nuevas vías de escritura en la OT: plan antes de escribir y `security` revisa **antes** de dar la tarea por lista (T-0020 hace la revisión final del conjunto). Es la tarea más grande de la épica: sigue el orden por puntos de control de "Plan sugerido".

## Objetivo

Que el asistente entienda lenguaje libre. Se dicta "hora y media de mano de obra a la 1234 BCD por el embrague y 4 litros de aceite 5W30", el backend transcribe (Groq, OpenAI o Gemini), interpreta con el LLM del taller sin que este vea datos personales, y deja un borrador con `ADD_LABOR`, `ADD_MATERIAL` o `CREATE_WORK_ORDER` resueltos y con sus dudas. Lo de un mecánico queda pendiente de que un ADMIN lo apruebe y se aplica con la identidad del ADMIN. Sin la feature de plan o sin IA configurada, el asistente sigue funcionando para fichajes y lo explica.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-02-asistente-voz/spec.md`: §Acciones v1, §Reglas de negocio, §Resolución (Trabajo y Material), §Sin IA o sin la feature, §Proveedores de voz a texto, §Refactor de `AiEstimatorProvider`, §Esquemas JSON, §"Volver a hablar", §Modelo de amenazas y §T-0018b. Es la fuente: no copies su contenido
- `docs/decisions/0005-asistente-voz.md` y D-087 a D-114 (D-104 a D-114 las tomó T-0018a, ver su `log.md`)
- `docs/work/F5-features/E-02-asistente-voz/T-0018-backend-asistente-voz/log.md` — qué dejó T-0018a, sus decisiones y sus "Pendiente / riesgos"
- `apps/backend/src/assistant/assistant-applier.registry.ts:36-60` — registro `type → applier`: MO, material y crear OT se añaden aquí; `implementedTypes()` es lo que activa cada acción en política y capacidades
- `apps/backend/src/assistant/lib/action-policy.ts:29-50` — la matriz de roles ya existe (`ADD_*` → TAP o APPROVAL; `CREATE_WORK_ORDER` → R, A, SA)
- `apps/backend/src/assistant/assistant-drafts.service.ts:76-121` (`create`: hoy solo `parseClockCommand`; aquí entra la IA y el multipart) y `:359-450` (`confirm` y `approve`)
- `apps/backend/src/assistant/assistant-resolver.service.ts:174` (`resolveClockStart`, patrón de resolución con dudas) y `:366` (`applyCorrection`)
- `apps/backend/src/assistant/assistant-settings.service.ts:87-116` — `getCapabilities` fija `stt.effective = BROWSER` y los `missing`; ahora debe calcular el efectivo real
- `apps/backend/src/estimations/ai-settings.service.ts` y `providers/*` — origen del refactor a `src/ai/`; `lib/job-text.ts:38-103` (`jobTokens`, `jobSimilarity`, `sanitizeForAi`)
- Servicios que se llaman al aplicar: `work-order-services/work-order-services.service.ts:45` (`createService`) y `:468-477` (`createLabor`), `work-order-parts/work-order-parts.service.ts:76` (`create`), `work-orders/work-orders.service.ts:371` (`create(tenantId, dto, capturedByUserId)`)
- Plataforma: `apps/platform-api/src/contract/dto/enums.ts:30` (`FEATURES`), `contracts/platform/v1/` (esquemas y fixtures), `docs/architecture/platform-contract.md`

## Requisitos / criterios de aceptación

**Refactor de la IA (sin cambios de comportamiento para F-EST)**
- [ ] `apps/backend/src/ai/` (`AiModule`) con `LlmProvider.completeJson` y `SpeechToTextProvider.transcribe`; se mueven `ai-settings.service.ts`, `providers/*` y `fetchWithTimeout`/`errorForStatus`; `/ai-settings` no cambia de ruta ni de roles. `EstimationsService` pasa a ser un caso de uso
- [ ] `errorForStatus` deja de concatenar el cuerpo de la respuesta en el mensaje (se registra el estado, no el cuerpo); `AiProviderError.kind` suma `UNSUPPORTED_AUDIO`, `TOO_LARGE` y `EMPTY`
- [ ] Los tests de estimación existentes pasan **sin tocar sus expectativas** (`estimations.service.spec.ts`, `estimation-lib.spec.ts`)

**Voz a texto**
- [ ] STT `GROQ_WHISPER`, `OPENAI` y `GEMINI` con URL fija por proveedor (sin `baseUrl`), `language: es`, `temperature: 0` y vocabulario fijo sin datos personales; reutiliza la clave de IA del mismo servicio si la del asistente está vacía
- [ ] `POST /assistant/drafts` acepta `multipart` (campo `audio`, `memoryStorage`, 2 MB) o JSON; tipo MIME en lista **y** firma de los primeros bytes (415 si no casan); transcripción ≤ 2.000 caracteres; 20 s de espera; errores en español según la tabla del spec (nunca la respuesta cruda del proveedor)
- [ ] El audio **nunca** se escribe en disco, BD ni logs; test que lo comprueba. `POST /assistant/settings/test` manda un WAV de silencio generado en memoria
- [ ] STT efectivo según D-094 (Groq con la feature, Navegador sin ella, sin cambiarse solo si falta la clave); `capabilities` y `missing` (`PLAN`, `AI_CONFIG`, `STT_KEY`) reflejan la realidad

**Interpretación**
- [ ] `tokenizePersonalData()` en `job-text.ts`: marcadores numerados (`[MATRICULA_n]`, `[TELEFONO_n]`, `[CORREO_n]`) con mapa en memoria para reinyectar; el texto que sale al LLM no contiene matrículas, teléfonos ni correos (tests con el juego de pruebas). `sanitizeForAi` no se toca
- [ ] Prompt del asistente y `parseAssistantActions` (esquema v1 del spec): acepta solo lo del esquema, trunca textos, descarta tipos desconocidos a `notUnderstood`, máx. 10 acciones, `plate` solo como marcador. El LLM no recibe ids, nombres de usuarios ni datos de la BD
- [ ] Un borrador respeta D-098: fichaje solo, `CREATE_WORK_ORDER` solo, MO y material juntos. La IA como respaldo del analizador de fichajes solo si el analizador no entiende y hay LLM

**Acciones y aprobación**
- [ ] `ADD_LABOR`, `ADD_MATERIAL` y `CREATE_WORK_ORDER`: resolución según el spec (trabajo por `jobTokens`/`jobSimilarity` con duda o creación del trabajo con su plantilla; material en `Material` activo con duda de los 5 mejores o placeholder; vehículo y OT existentes para crear OT) y applier registrado. Minutos a `billedMinutes` y a `estimatedMinutes` solo si la labor es nueva; la MO de un MECHANIC se le asigna (D-103)
- [ ] Se aplican llamando a `createService`, `createLabor`, `WorkOrderPartsService.create` y `WorkOrdersService.create` **con la identidad del ADMIN que aplica** (o del autor en crear OT); sin cambiar roles de ningún endpoint existente. La OT se revalida al aplicar
- [ ] MO y material de M, R o AD pasan a `PENDING_APPROVAL` al confirmar y no crean nada; `approve` los aplica. Un ADMIN los aplica al confirmar. Con la feature perdida, un pendiente se puede aprobar (aplicar no llama a la IA)
- [ ] Resuelto el caso de T-0018a: confirmar con acciones `FAILED` y `PENDING_APPROVAL` a la vez no deja el borrador en un estado incoherente (definir y testear)
- [ ] `POST /assistant/drafts/:id/redictate` (autor, `OPEN`; audio o texto): con IA reenvía el borrador resumido como pistas y **conserva las elecciones** del usuario en acciones con el mismo `type` y pista; sin IA vuelve a analizar el texto. Sube `revision`

**Gating y errores**
- [ ] Sin `voiceAiAllowed`: STT efectivo Navegador, fichajes sí y el resto con el mensaje "no incluido en el plan"; con la feature y sin LLM: "Falta configurar la IA del taller"; sin clave de STT: dice qué falta. Los mensajes son los del spec (tabla "Qué ve cada rol")
- [ ] El limitador cubre el audio y el LLM; y se corrige el aviso de T-0018a: no cuenta las peticiones con cuerpo inválido

**Plataforma**
- [ ] `voiceAi` añadido a `FEATURES` (`apps/platform-api/src/contract/dto/enums.ts`), al esquema JSON, a las fixtures de `contracts/platform/v1/` (`generate-example.mjs`) y a `featuresInUse`; cambio aditivo según `platform-contract.md`; `platform-web` muestra la feature en planes y licencias. Los planes **no** se tocan por migración (D-073). Nota en `deployment-vps.md`: desplegar la plataforma antes que las instancias que informen `voiceAi`

**Spike**
- [ ] Spike de Groq: las 30 frases del embrión de T-0018a más las de MO y material, con el LLM real (latencia y acierto) y, si el usuario aporta grabaciones, con STT real. Resultado y conclusiones en el `log.md`; si cambia algo del diseño, se anota como decisión

**Calidad**
- [ ] Tests: matriz de roles de las tres acciones nuevas con `RolesGuard` real, aislamiento (ids de otro tenant en `PATCH` de `resolved`, material, trabajo y vehículo), `parseAssistantActions` con salidas hostiles (inyección, campos extra, ids, JSON roto), tokenización con reinyección, firma de bytes del audio, errores del proveedor simulado, `redictate` conservando elecciones y aprobación por otro ADMIN
- [ ] `security` revisa el diff antes del cierre: audio y LLM hacia terceros, tokenización, escalada de permisos y doble aplicación; P1 y P2 corregidos
- [ ] Docs: `node scripts/docs/generate.mjs`; `features.md` (F-VOICE y nota en F-EST: proveedores en `src/ai/`); `security.md` si surgen SEC nuevas; `platform-contract.md` si cambia
- [ ] Changelog: Interno: IA, voz a texto y mano de obra, material y crear OT del asistente de voz (sin interfaz todavía)

## Fuera de alcance

- Frontend, grabadora y bandeja (T-0019a/b) y la revisión final del conjunto (T-0020)
- Whisper local, `baseUrl` configurable para STT, ampliar SSRF (SEC-09) y rate limiting global (SEC-02)
- Presupuestos, citas, altas de cliente o vehículo y fichar a otro mecánico
- Cambios de roles en endpoints existentes; arreglar los 21 tests preexistentes rotos o el lint masivo (tareas aparte)

## Decisiones abiertas (preguntar al usuario antes de implementar)

- **Claves y grabaciones para el spike**: para probar Groq real hace falta una clave de Groq (gratuita) y, si se quiere probar el STT, de 5 a 10 grabaciones cortas reales del taller (ruido, matrículas dictadas). Sin ellas, el spike se hace con el LLM simulado y queda pendiente de validar con voz real
- **Tamaño**: si al planificar la tarea no cabe en una conversación, partirla en dos con el usuario: (1) refactor, tokenización, interpretación y acciones; (2) STT multi-proveedor, plataforma y spike. El plan por puntos de control está pensado para cortar ahí

## Plan sugerido por agente

1. **backend**, punto de control A: refactor a `src/ai/` + errores nuevos; tests de estimación en verde antes de seguir
2. **backend**, punto de control B: `tokenizePersonalData`, prompt y `parseAssistantActions`; resolución de trabajo y material; appliers de `ADD_LABOR`, `ADD_MATERIAL` y `CREATE_WORK_ORDER`; aprobación; `redictate`; gating y mensajes
3. **backend**, punto de control C: STT de los tres proveedores, `multipart`, firma de bytes, `settings/test` y STT efectivo
4. **backend**: `voiceAi` en la plataforma (`platform-api`, `platform-web`, contrato y fixtures)
5. **qa**: tablas y tests de cada punto de control, a la vez que se escribe, no al final; spike
6. **security**: revisión del diff completo; se corrige y se vuelve a revisar si hay P1 o P2

## Verificación

```bash
cd apps/backend
pnpm exec prisma generate
pnpm build
pnpm test -- assistant
pnpm test -- estimations
pnpm test -- time-entries
cd ../platform-api && pnpm build && pnpm test
cd ../platform-web && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
```
