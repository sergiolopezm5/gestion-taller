# F-VOICE · Asistente de voz · evaluación y diseño

> Ampliada el 2026-12-02 por D-139 a D-141: ver [ampliacion-paridad-y-citas.md](ampliacion-paridad-y-citas.md).

> T-0017 · 2026-12-01 · Entrada: [brief.md](brief.md). Decisiones de partida: D-087 a D-091, más las **decisiones del usuario del 2026-12-01** (aprobación solo ADMIN, crear OT solo R/A/SA, Groq preseleccionado, 30 días, venta básica + feature de plan), que prevalecen sobre el brief y matizan D-088. ADR: [0005](../../../decisions/0005-asistente-voz.md).

**Veredicto:** hacer ahora (F5, prioridad sobre el resto de la plataforma por D-090). Encaja en el alcance, no da permisos nuevos y reutiliza la IA, los fichajes y los servicios de la OT.
**Tamaño:** L en total, partido en 5 tareas S/M (T-0018a, T-0018b, T-0019a, T-0019b, T-0020) · **Valor:** alto (el mecánico apunta sin soltar la herramienta) · **Riesgo:** medio (datos personales hacia terceros, nueva vía de escritura, dependencia de HTTPS).

## Problema y usuarios

- **MECHANIC**: hoy ficha desde "Mis trabajos" con las manos sucias y no puede apuntar material ni mano de obra (endpoints solo ADMIN). Lo dice de palabra y alguien lo apunta después, o se pierde.
- **RECEPTIONIST**: abre OT a mano en el mostrador mientras atiende.
- **ADMIN**: es quien apunta mano de obra y material; recibe los avisos de palabra.

El asistente convierte una frase en un **borrador** que la persona valida. La IA nunca escribe en la BD.

## Encaje

- Scope: dentro (operaciones de ejecución y recepción; "estimación IA opcional" ya está en el alcance). Presupuestos, citas y altas, fuera (D-087).
- Relación con features: **F-VOICE nueva**; amplía **F-EST** (proveedores de IA, refactor), **F-CFG** (Ajustes > Asistente), y usa **F-TIME**, **F-SRV**, **F-PARTS**, **F-WO**, **F-INV** sin cambiar sus endpoints. Feature de plan nueva en **F-PLATFORM** (catálogo `FEATURES`).
- Conflictos: D-088 decía que aprueban ADMIN **o RECEPTIONIST**. La decisión del usuario del 2026-12-01 lo restringe a ADMIN (D-092). Ningún otro conflicto con ADR 0002 a 0004.

## Propuesta funcional

### Flujo

1. Botón de micrófono global (barra superior; flotante en móvil) y otro en la ficha de OT, que fija la OT como contexto.
2. Pulsar → grabar (máx. 60 s) → parar. Siempre hay campo de texto alternativo.
3. El backend transcribe (si el audio va a la nube), interpreta y resuelve. Devuelve el borrador: **transcripción editable** y una tarjeta por acción con los datos resueltos y las dudas como selectores.
4. Botones: **Confirmar** (o "Enviar a aprobar", según rol y acción) · **Volver a hablar** · **Descartar**.
5. Lo que necesita aprobación aparece en la bandeja de ADMIN, que lo revisa, puede corregirlo y lo **aprueba** (se aplica) o lo **rechaza**.

### Acciones v1

| Acción (`type`) | Ejemplo | Interpreta | Se aplica con | Feature de plan |
|---|---|---|---|---|
| `CLOCK_START` | "Empieza fichaje en la 1234 BCD" | analizador sin IA (el LLM, solo como respaldo si está disponible) | `TimeEntriesService.startOwn` con el autor | no (básico) |
| `CLOCK_STOP` | "Para fichaje" / "termino" | analizador sin IA | `TimeEntriesService.stopEntry` sobre el fichaje activo del autor | no (básico) |
| `ADD_LABOR` | "Hora y media de mano de obra a la 1234 BCD por el embrague" | LLM | servicios de `work-order-services` (crear trabajo si no existe + crear línea de MO) con la identidad del ADMIN que aplica | `voiceAi` |
| `ADD_MATERIAL` | "4 litros de aceite 5W30 y un filtro a la 1234 BCD" | LLM | `WorkOrderPartsService.create` con la identidad del ADMIN que aplica | `voiceAi` |
| `CREATE_WORK_ORDER` | "Abre una OT a la 1234 BCD, cambio de pastillas delanteras" | LLM | `WorkOrdersService.create` con el autor (R, A, SA) | `voiceAi` |

### Reglas de negocio

1. **El asistente no da permisos nuevos** ni cambia los roles de ningún endpoint. Cada acción se aplica llamando al servicio existente con las mismas validaciones que a mano.
2. **Composición del borrador** (D-098):
   - un borrador se refiere a **una sola OT** (varias OT en una frase, fuera de v1);
   - un fichaje va **solo** en su borrador;
   - `CREATE_WORK_ORDER` va **solo** en su borrador, con sus trabajos dentro; la MO y el material de una OT nueva se dictan después, sobre la OT ya creada;
   - `ADD_LABOR` y `ADD_MATERIAL` pueden ir juntos (hasta 10 acciones por borrador).
3. **Fichajes** (D-088): sin aprobación, pero **siempre** un toque de confirmación, aunque no haya dudas. Solo para uno mismo (fichar a otro, fuera).
4. **Mano de obra y material** (D-092): si el autor es ADMIN o SUPERADMIN, al confirmar se aplica. Si es MECHANIC, RECEPTIONIST o ADMINISTRATION, al confirmar pasa a `PENDING_APPROVAL` y lo aplica un ADMIN. Se registran autor y aprobador.
5. **Crear OT** (D-093): solo RECEPTIONIST, ADMIN y SUPERADMIN, sin aprobación (basta con confirmar). MECHANIC y ADMINISTRATION ven la tarjeta bloqueada con el motivo. Es más estricto que `POST /work-orders` (cualquier rol, SEC-07); el endpoint no cambia.
6. **Bloqueo, no fallo**: una acción no permitida al rol, o sin la feature de plan, se muestra bloqueada con el motivo y no se puede confirmar.
7. **Al aplicar se revalida todo** (OT editable, no facturada, trabajo de la OT, labor no cerrada, ids del tenant). Si algo cambió desde el dictado, la acción queda `FAILED` con el motivo y el resto sigue.
8. **Idempotencia**: una acción `APPLIED` no se vuelve a aplicar. Un doble toque o dos ADMIN aprobando a la vez no duplican líneas (ver "Concurrencia").
9. **Retención** (D-095): el borrador caduca a los **30 días de crearse**, en cualquier estado, y se borra. El audio **no se guarda nunca**.

### Matriz de roles por acción

"Toque" = se aplica al confirmar el propio borrador. "→ ADMIN" = al confirmar queda pendiente de aprobación.

| Acción | MECHANIC | RECEPTIONIST | ADMINISTRATION | ADMIN | SUPERADMIN |
|---|---|---|---|---|---|
| Usar el asistente (dictar o escribir) | sí | sí | sí | sí | sí |
| `CLOCK_START` (propio) | toque | bloqueada: "Tu rol no ficha" | bloqueada: "Tu rol no ficha" | toque | toque |
| `CLOCK_STOP` (propio) | toque | toque | toque | toque | toque |
| `ADD_LABOR` | → ADMIN | → ADMIN | → ADMIN | toque | toque |
| `ADD_MATERIAL` | → ADMIN | → ADMIN | → ADMIN | toque | toque |
| `CREATE_WORK_ORDER` | bloqueada | toque | bloqueada | toque | toque |
| Ver borradores | los suyos | los suyos | los suyos | todos los del taller | todos |
| Corregir un borrador | el suyo, `OPEN` | el suyo, `OPEN` | el suyo, `OPEN` | el suyo `OPEN` y cualquiera `PENDING_APPROVAL` | igual que ADMIN |
| Aprobar / rechazar | no | no | no | sí | sí |
| Ajustes del asistente | no | no | no | sí | sí |

`CLOCK_START` sigue `CAN_CLOCK_IN_ROLES` (M, A, SA) de `time-entries.service.ts`; `CLOCK_STOP`, `stopEntry` (dueño o gestión).

**Cambios de roles en endpoints existentes: ninguno.** `work-order-parts`, `work-order-labors`, `work-order-services` siguen solo ADMIN; `time-entries/start` sigue M, A, SA; `POST /work-orders` sigue igual (SEC-07 sigue abierto, aparte).

### Con qué permisos se aplica (respuesta a la pregunta abierta)

El borrador aprobado se aplica **con la identidad y el rol del ADMIN que aprueba** (o del ADMIN autor), llamando a los mismos servicios que usan los controladores (D-092). No es una "acción del sistema": el servicio recibe `tenantId` del JWT del aprobador y su `userId`. Como solo ADMIN aprueba, no hace falta ampliar roles. El borrador guarda `authorUserId`, `authorRole`, `approvedByUserId` y `approvedAt`.

Los fichajes y la creación de OT se aplican con la identidad del **autor** (son suyos y no pasan por aprobación).

### Resolución (backend, siempre con `tenantId` del JWT)

Orden: **normalizar → tokenizar → interpretar → reinyectar → resolver localmente**. El LLM devuelve **pistas de texto, nunca ids**; los ids los pone el backend contra la BD del tenant (D-097).

**Matrícula**
- Normalizador determinista antes de nada: números dichos ("uno dos tres cuatro", "mil doscientos treinta y cuatro"), letras deletreadas ("be ce de", "be de Barcelona") → `1234BCD`. Formatos: actual (`0000 BBB`, sin vocales, Ñ ni Q) y provincial antiguo (`M-1234-AB`), los mismos que `PLATE` de `job-text.ts`.
- Se compara normalizando **los dos lados** (mayúsculas, sin espacios ni guiones) contra `Vehicle.plate` y, para OT sin vehículo, `WorkOrder.vehiclePlateText`.
- Matrícula completa (también extranjeras, ciclomotores o históricas sin 4 dígitos seguidos): se busca por sus tramos de letras y dígitos y se filtra comparando la matrícula normalizada completa (T-0022). Dictada, el normalizador solo reconoce los formatos españoles; las demás se escriben o se eligen en la tarjeta.
- Solo dígitos ("la del 1234"): se buscan vehículos con OT abierta cuya matrícula contenga esos dígitos. Uno solo → se propone **marcado como coincidencia parcial** (la tarjeta lo resalta). Varios → duda.
- Con la OT fijada por el botón de la ficha, no hace falta matrícula; si se dicta otra distinta, duda: "¿la OT abierta o la 1234 BCD?".

**OT**
- OT abierta = `invoicedAt` nulo y `status` distinto de `CANCELLED`; si está `DONE` o `DELIVERED`, aviso sin bloqueo (T-0022, criterio único en `work-orders/lib/work-order-status.ts`, ver `architecture/backend.md`).
- Ninguna → `CLOCK_START`, `ADD_LABOR` y `ADD_MATERIAL` bloqueadas ("La 1234 BCD no tiene OT abierta"). Varias → duda con selector (número interno, fecha, título) y buscador (`GET /assistant/lookup/work-orders`, con límite y paginación).
- `CREATE_WORK_ORDER` (D-139): matrícula del tenant → ese vehículo y su cliente. Matrícula que no existe → OT con matrícula temporal (`vehiclePlateText`) y contacto temporal tecleado en la tarjeta, como el formulario manual. Sin matrícula → duda con buscador de vehículos (`GET /assistant/lookup/vehicles`, R, A y SA) o matrícula temporal. Sin trabajos → el backend crea el «Servicio» de 0 minutos. Si ya tiene una OT abierta → aviso, no bloqueo. Cada trabajo enlaza su `ServiceTemplate` si la hay.
- `CREATE_APPOINTMENT` (T-0023, D-140, D-141): mismo vehículo, matrícula temporal y contacto que crear OT (ahora también dictado: `[NOMBRE_n]` y teléfonos hablados). Minutos dictados o del estimador de la agenda (histórico → IA → plantilla); si no, duda. Fechas habladas calculadas por el backend (`lib/spoken-date.ts`) con la zona del taller. Hora exacta comprobada con `checkPlacements`: taller cerrado, fuera de horario o varios días → no se confirma a esa hora (decisión del usuario, más estricto que la agenda manual); el resto, aviso. Primer hueco, un día o la semana que viene → 3 huecos de `suggest` con el primero preseleccionado (duda `CHOICE`). Contrato completo: [T-0023/contrato.md](T-0023-backend-cita-voz/contrato.md).
- Acciones sobre citas existentes (T-0024, D-140): `RESCHEDULE_APPOINTMENT`, `SET_APPOINTMENT_STATUS` (`CANCELLED`, `NO_SHOW`, `SCHEDULED`), `ADD_APPOINTMENT_JOBS` y `ASSIGN_APPOINTMENT_MECHANIC`, una por borrador. La cita se localiza por `plate` y/o `target { day, time }` entre las `SCHEDULED`/`CONFIRMED` desde hoy (para reactivar, las `CANCELLED`/`NO_SHOW`): una → esa; varias → duda `appointmentId`; ninguna → bloqueada; recibida → bloqueada. Mover y asignar tocan solo la visita principal (con aviso si hay más). Reactivar avisa si choca o ya pasó, no bloquea. Añadir trabajos replica la agenda manual: no alarga la visita (aviso). Al aplicar se relee la cita y, si cambió, `FAILED`. Nunca se elimina. Contrato: [T-0024/contrato.md](T-0024-backend-acciones-citas/contrato.md).

**Trabajo (fichaje)**
- Candidatos: `WorkOrderService` de la OT con estado `DRAFT` o `IN_PROGRESS`.
- Se elige solo si hay un único trabajo pendiente, o una única labor `PENDING`/`IN_PROGRESS` asignada al autor (y entonces también se envía `workOrderServiceLaborId`). Si no, duda.
- Si el autor es MECHANIC, solo se ofrecen las labores asignadas a él (misma regla que `startOwn`, que rechaza a un mecánico en una labor sin asignar). ADMIN y SUPERADMIN ven todas las labores del trabajo (T-0022). OT en `WAITING_PARTS` con labor → bloqueada con el motivo de `startOwn`.
- Si el autor ya tiene un fichaje activo, la tarjeta lo dice: "Se parará el fichaje de la 5678 FGH" (`startOwn` hace `autoStopRunning`).

**Trabajo (mano de obra)**
- La pista (`jobHint`, p. ej. "embrague") se compara con los trabajos de la OT con `jobTokens`/`jobSimilarity`. Coincidencia clara (un candidato por encima del umbral) → ese trabajo. Varios → duda. Ninguno → se propone **crear el trabajo** con ese nombre, enlazado a la `ServiceTemplate` que encaje por `normalizeJobName`, si la hay. Se admiten trabajos en cualquier estado, con aviso si está terminado o cancelado (T-0022).
- Tarifa (T-0022): la de la plantilla del trabajo (primera labor con tarifa); si no, la tarifa por defecto del taller (`TenantSettings.defaultLaborRate`); si no, la línea queda sin importe y la tarjeta lo avisa y deja teclearla. La nota dictada va a la descripción de la labor.
- Minutos: los que se dictan, convertidos ("hora y media" → 90). Rango 1 a 2.400. A qué campo van (`billedMinutes`, `estimatedMinutes` o ambos): **pregunta abierta** (recomendación en "Preguntas").

**Material**
- La pista (`query`, p. ej. "aceite 5W30") se busca en `Material` del tenant activo (`name`, `nameNormalized`, `sku`, `ean`, `manufacturerRef`, `brand`).
- Una coincidencia clara con `InventoryItem` → línea de inventario (`inventoryItemId`). Varias → duda con los 5 mejores. Ninguna → **placeholder** (`isPlaceholder: true`, `placeholderLabel` = la pista), que entra en el circuito de compras como hoy.
- Material sin `InventoryItem`: placeholder con el nombre del material (el DTO actual solo admite `inventoryItemId`; ver "Preguntas").
- Cantidad y unidad normalizadas (`ud`, `L`, `cl`, `ml`, `kg`, `g`, `m`, `cm`, `mm`). Si la unidad dicha no es la de `Material.unit`, se convierte la cantidad dentro de la misma magnitud (volumen, masa, longitud) y la tarjeta enseña la conversión («500 ml → 0,5 L»); sin conversión exacta posible → bloqueada con motivo (T-0022). Al aplicar, si la unidad del catálogo cambió, la acción falla.
- Trabajo: pista con una coincidencia → ese; empate, o varios trabajos sin pista → duda con la opción «Sin trabajo concreto»; un único trabajo sin pista → se elige solo.
- Precios y efecto en stock: los que pone el servicio al crear la línea a mano.

**Mecánico por nombre**: fuera de v1 (fichar a otro está fuera). El LLM no recibe nombres de usuarios.

### Sin IA o sin la feature de plan

Venta (decisión del usuario 5, D-096):
- **Básico, todos los talleres**: voz a texto del **navegador** (o texto escrito), fichajes con el analizador sin IA, borradores y bandeja.
- **Feature de plan `voiceAi`**: voz a texto en la nube (Groq, Gemini, OpenAI) e interpretación con LLM (`ADD_LABOR`, `ADD_MATERIAL`, `CREATE_WORK_ORDER`, respaldo del analizador de fichajes y "Volver a hablar" con IA).

**Qué queda preseleccionado** (D-094):
- Ajuste `sttProvider` sin elegir (`null`):
  - con la feature: efectivo **Groq Whisper**;
  - sin ella: efectivo **Navegador**.
- Si el taller pierde la feature con un proveedor de nube guardado, el efectivo pasa a Navegador y lo guardado se conserva para cuando vuelva.

**Qué ve cada rol**

| Situación | Todos los roles | ADMIN y SUPERADMIN además |
|---|---|---|
| Sin la feature | Micrófono con dictado del navegador y campo de texto. Fichajes funcionan. Una frase que no es fichaje da una tarjeta informativa: "Con el plan del taller el asistente solo entiende fichajes: «empieza fichaje en la 1234 BCD», «para fichaje»". Si contiene palabras de MO, material u OT: "Apuntar mano de obra, material o crear OT por voz no está incluido en el plan del taller". | En Ajustes > Asistente, los proveedores de nube aparecen desactivados con "No incluido en tu plan". |
| Con la feature, sin LLM configurado | Igual que sin feature para las acciones de IA, con el motivo "Falta configurar la IA del taller". | "Configúrala en Ajustes > IA" con enlace. |
| Con la feature, STT de nube sin clave | Aviso "Falta la clave de voz a texto de Groq" y campo de texto. **No se cambia solo al navegador** (el taller eligió dónde va el audio; el dictado de Chrome también lo manda fuera). | Enlace a Ajustes > Asistente. |
| Navegador sin Web Speech (Firefox) y STT = Navegador | Sin micrófono; campo de texto y el motivo. | Sugerencia de proveedor de nube si el plan lo incluye. |
| Contexto no seguro (sin HTTPS, salvo `localhost`) | Sin micrófono; campo de texto y "El micrófono necesita conexión segura". | "Hace falta HTTPS en el servidor (T-0021)". |
| Asistente desactivado por el ADMIN | Sin botón. | Interruptor en Ajustes > Asistente. |

Un borrador pendiente creado con IA **se puede aprobar aunque el taller pierda la feature**: aplicar no llama a la IA. Lo que se bloquea es interpretar de nuevo.

**`license: null`** (D-077, D-096): la instancia no cambia nada. El indicador local `TenantSettings.voiceAiAllowed` conserva su valor:
- nace a `false`, como `plateLookupAllowed`;
- hasta que exista el agente (T-0008a), lo pone el proveedor con `pnpm tenant:features --voice-ai on|off`;
- con licencia, el agente lo fija desde `license.features.voiceAi`;
- con `license: null`, no lo toca.

Un taller sin licencia y con el indicador a `false` tiene el asistente básico. **Recomendación** (marcada así): no activarlo por migración en los talleres existentes; el proveedor lo activa con el script al taller en producción si se lo vende o regala.

Estado en la app del taller: **no existe hoy ningún lector de `license.features`** (no hay agente; T-0008a). Las features de pago se modelan con un indicador local `<feature>Allowed` en `TenantSettings`, que pone un script (`set-tenant-features.ts`). F-VOICE sigue ese patrón; T-0008a solo tendrá que mapear `voiceAi → voiceAiAllowed`.

### Proveedores de voz a texto (STT)

| Proveedor (`VoiceSttProvider`) | Dónde se transcribe | Modelo por defecto (sugerido, cambia a menudo) | Formatos | Requiere |
|---|---|---|---|---|
| `BROWSER` | En el navegador (Web Speech API). **Chrome lo manda a servidores de Google** salvo el modo en el dispositivo (`processLocally`, Chrome 139+, paquete es-ES); Safari usa los servicios de Apple | — | no aplica: llega texto | contexto seguro; Chrome, Edge, Android o Safari (Firefox no) |
| `GROQ_WHISPER` | Groq, `POST https://api.groq.com/openai/v1/audio/transcriptions` | `whisper-large-v3-turbo` | webm, mp4/m4a, ogg, wav, mp3, flac | clave de Groq + `voiceAi` |
| `OPENAI` | OpenAI, `POST https://api.openai.com/v1/audio/transcriptions` | `gpt-4o-mini-transcribe` (alternativa `whisper-1`) | webm, mp4/m4a, ogg, wav, mp3, flac | clave de OpenAI + `voiceAi` |
| `GEMINI` | Google, `generateContent` con el audio en línea y la instrucción "transcribe literalmente en español" | `gemini-flash-latest` | según su documentación: wav, mp3, aac, ogg, flac; **webm y mp4 de Safari, a verificar en el spike** | clave de Gemini + `voiceAi` |

- **Parámetros**: `language: "es"`, `temperature: 0` y, en Whisper, un `prompt` de vocabulario fijo sin datos personales ("matrícula, OT, fichaje, mano de obra, embrague, pastillas, 5W30…").
- **Formatos del navegador**: `MediaRecorder` con `audio/webm;codecs=opus` (Chrome, Edge, Android) o `audio/mp4` (Safari iOS y macOS), a 32 kbps si el navegador lo permite. El backend admite `audio/webm`, `audio/mp4`, `audio/m4a`, `audio/ogg`, `audio/wav` y `audio/mpeg`. Comprueba el tipo declarado **y** la firma de los primeros bytes; si no casan, 415. Sin transcodificar (no se añade ffmpeg).
- **Límites**:
  - audio de 60 s como máximo (corte en el cliente) y 2 MB por petición (`multer`, memoria, independiente del límite JSON de 15 MB);
  - transcripción de 2.000 caracteres como máximo;
  - texto escrito o editado, 1.000;
  - tiempo de espera de 20 s para STT y 20 s para el LLM.
- **Errores** (mensaje en español, nunca la respuesta cruda del proveedor al usuario no ADMIN):

| Tipo (`AiProviderError.kind`) | Cuándo | Mensaje |
|---|---|---|
| `AUTH` | 401/403 | "La clave de voz a texto no es válida" (ADMIN: enlace a Ajustes) |
| `QUOTA` | 429 | "Se agotó la cuota del proveedor; escribe la orden o inténtalo más tarde" |
| `TIMEOUT` | más de 20 s | "El proveedor tardó demasiado" |
| `NETWORK` | sin conexión | "No se pudo contactar con el proveedor"; la app sigue funcionando (principio 7 de `deployment-models.md`) |
| `UNSUPPORTED_AUDIO` (nuevo) | 415 o formato rechazado | "Este navegador graba en un formato que el proveedor no admite" |
| `TOO_LARGE` (nuevo) | más de 2 MB | "La grabación es demasiado larga (máx. 60 s)" |
| `EMPTY` (nuevo) | transcripción vacía | "No se ha entendido nada; repite o escribe" |
| `CONFIG` | falta clave o modelo | lo que falta, según la tabla anterior |

- **Clave**: propia del asistente, cifrada como la de IA (`CredentialCryptoService`). Si está vacía y el proveedor de IA de estimación es del mismo servicio (Gemini con Gemini, o el compatible con OpenAI apuntando a `api.groq.com` o `api.openai.com`), se usa esa. Así el taller con Groq ya configurado no tiene que repetirla.
- **URL fija por proveedor**, sin `baseUrl` configurable para STT. No amplía el SSRF de SEC-09. Son APIs de terceros, como `GEMINI_URL` hoy, no dominios propios (regla 10).
- **Aviso de privacidad** en Ajustes > Asistente, siempre visible y **sin aceptación obligatoria** (decisión del usuario 3). Texto propuesto:

  > El audio que grabas se envía al proveedor de voz a texto elegido (Groq, Google u OpenAI; con "Navegador", a Google o Apple según el navegador) para convertirlo en texto. La app **no guarda el audio**. Los planes gratuitos de algunos proveedores pueden usar los datos para mejorar sus modelos. Antes de enviar el texto a la IA, la app quita matrículas, teléfonos y correos, y el nombre del cliente cuando lo dices tras «a nombre de», «cliente» o «se llama»; un nombre dicho de otra forma puede llegar a la IA. Los borradores se borran a los 30 días.

  (Línea del nombre añadida en T-0023, D-141; el texto de la UI lo actualiza T-0025.)

  Debajo del botón de micrófono, la primera vez, un enlace "Cómo se usa tu voz" que abre el mismo texto.
- **Probar**: `POST /assistant/settings/test` manda un WAV de silencio de 1 s generado en memoria y comprueba la clave sin enviar voz real.

### Refactor propuesto de `AiEstimatorProvider` (D-099)

Hoy `AiEstimatorProvider.estimate()` mezcla el transporte (URL, cabeceras, errores) con el prompt de estimación. Propuesta, sin cambio de comportamiento para F-EST:

1. Nuevo módulo `apps/backend/src/ai/` (`AiModule`):
   - se mueven `ai-settings.service.ts`, `providers/*` y `fetchWithTimeout`/`errorForStatus` (`ai/lib/http.ts`);
   - `EstimationsModule` lo importa;
   - `/ai-settings` no cambia de ruta ni de roles.
2. Dos interfaces:
   ```ts
   interface LlmProvider {
     readonly name: 'GEMINI' | 'OPENAI_COMPATIBLE';
     completeJson(req: { system: string; user: string; temperature?: number; maxOutputTokens?: number },
                  config: AiProviderConfig): Promise<string>;   // texto JSON crudo
   }
   interface SpeechToTextProvider {
     readonly name: 'GROQ_WHISPER' | 'OPENAI' | 'GEMINI';
     transcribe(audio: { data: Buffer; mimeType: string },
                opts: { language: 'es'; vocabularyHint?: string },
                config: AiProviderConfig): Promise<{ text: string }>;
   }
   ```
3. La estimación pasa a ser un **caso de uso**: `EstimationsService` construye `AI_SYSTEM_PROMPT` + `buildUserPrompt` y llama a `completeJson` y a `parseAiJobs`. El asistente hace lo mismo con su prompt y su `parseAssistantActions`.
4. `AiProviderError.kind` suma `UNSUPPORTED_AUDIO`, `TOO_LARGE` y `EMPTY`. `errorForStatus` deja de concatenar el cuerpo de la respuesta en el mensaje (se registra el estado HTTP, no el cuerpo).
5. Los tests actuales de estimación (`estimations.service.spec.ts`, `estimation-lib.spec.ts`) deben pasar sin cambios de expectativas.

### Entidad de borrador (`AssistantDraft`)

```prisma
enum VoiceSttProvider { BROWSER GROQ_WHISPER GEMINI OPENAI }
enum AssistantDraftStatus { OPEN PENDING_APPROVAL APPLIED REJECTED DISCARDED }
enum AssistantDraftSource { VOICE_CLOUD VOICE_BROWSER TEXT }

model AssistantDraft {
  id               String               @id @default(uuid())
  tenantId         String
  authorUserId     String
  authorRole       Role                 // copia al crear
  source           AssistantDraftSource
  sttProvider      VoiceSttProvider?
  usedAi           Boolean              @default(false) // si pasó por el LLM
  transcript       String               // ≤ 2000, editable por el autor mientras OPEN
  contextWorkOrderId String?            // OT fijada desde la ficha
  workOrderId      String?              // OT resuelta (una por borrador)
  actions          Json                 // AssistantActionV1[], esquema abajo
  schemaVersion    Int                  @default(1)
  status           AssistantDraftStatus @default(OPEN)
  revision         Int                  @default(0) // concurrencia optimista
  applyingAt       DateTime?            // reclamo para aplicar (ver Concurrencia)
  confirmedAt      DateTime?
  approvedByUserId String?
  approvedAt       DateTime?
  rejectedByUserId String?
  rejectedAt       DateTime?
  rejectReason     String?              // ≤ 300
  appliedAt        DateTime?
  expiresAt        DateTime             // createdAt + 30 días, fijo
  createdAt        DateTime             @default(now())
  updatedAt        DateTime             @updatedAt
  @@index([tenantId, status])
  @@index([tenantId, authorUserId, createdAt])
  @@index([expiresAt])
}
```

Relaciones con `Tenant` y `User`; `workOrderId` sin FK para que borrar una OT no falle. Al aplicar se revalida. Migración **aditiva** (tabla y enums nuevos, columnas nuevas en `TenantSettings`).

**Estados**

```
OPEN ──confirmar (todo aplicable por el autor)──▶ APPLIED
OPEN ──confirmar (hay MO/material y autor ≠ ADMIN)──▶ PENDING_APPROVAL ──aprobar──▶ APPLIED
                                                         └──rechazar──▶ REJECTED
OPEN | PENDING_APPROVAL ──descartar (autor)──▶ DISCARDED
cualquiera ──expiresAt < ahora──▶ (borrado)
```

- Estado de cada acción: `READY`, `NEEDS_INPUT` (tiene dudas), `BLOCKED` (rol, plan, OT), `PENDING_APPROVAL`, `APPLIED`, `FAILED` (al aplicar; con motivo) o `REJECTED`.
- No se puede confirmar con acciones en `NEEDS_INPUT`. Las `BLOCKED` se ignoran al confirmar, y si todas lo están no hay botón de confirmar.
- Si alguna acción queda `FAILED`, el borrador **no cambia de estado**: sigue `OPEN` (autor) o `PENDING_APPROVAL` (ADMIN), con las aplicadas bloqueadas, y se puede corregir y reintentar. Pasa a `APPLIED` cuando no queda ninguna acción pendiente de aplicar.
- Mixto de un RECEPTIONIST: no se da, porque crear OT va sola (regla 2). El caso mixto de ADMIN no existe, porque aplica todo.

**Caducidad**:
- `expiresAt = createdAt + 30 días`; no se prorroga;
- todas las consultas filtran `expiresAt > now()`;
- un cron diario (`@nestjs/schedule` ya está en las dependencias pero sin registrar: hay que añadir `ScheduleModule.forRoot()`) borra los caducados de todos los tenants por `expiresAt`, sin leer el contenido.

**Quién lo ve**: el autor, los suyos; ADMIN y SUPERADMIN, todos los del tenant. Nadie de otro tenant (filtro `TenantPrisma.where` en todo).

**Concurrencia**:
- confirmar, aprobar y aplicar reclaman el borrador con `updateMany({ where: { id, tenantId, revision, applyingAt: null o > 2 min }, data: { applyingAt: now, revision: +1 } })`;
- si no se actualiza ninguna fila → 409 "Otra persona está aplicando este borrador";
- cada acción guarda `result` (ids creados) al aplicarse, y las `APPLIED` se saltan al reintentar.

### Esquemas JSON

**Salida del LLM (v1)**: lo único que se acepta. Se valida campo a campo y lo desconocido se descarta. Se pide con `response_format: json_object` (OpenAI-compatible) o `responseMimeType: application/json` (Gemini).

```json
{
  "schemaVersion": 1,
  "plate": "[MATRICULA_1]",
  "actions": [
    { "type": "ADD_LABOR", "jobHint": "embrague", "minutes": 90, "note": null },
    { "type": "ADD_MATERIAL", "query": "aceite 5W30", "quantity": 4, "unit": "L", "jobHint": null },
    { "type": "ADD_MATERIAL", "query": "filtro de aceite", "quantity": 1, "unit": "ud", "jobHint": null }
  ],
  "notUnderstood": []
}
```

Reglas de validación:
- `type` ∈ {`CLOCK_START`, `CLOCK_STOP`, `ADD_LABOR`, `ADD_MATERIAL`, `CREATE_WORK_ORDER`}; cualquier otro, a `notUnderstood`;
- como mucho 10 acciones;
- textos de 120 caracteres como máximo, sin saltos de línea;
- `minutes`, entero de 1 a 2.400;
- `quantity`, de más de 0 a 9.999, con 3 decimales;
- `unit` ∈ {`ud`, `L`, `ml`, `kg`, `g`, `m`} o `null`;
- `plate`: solo un marcador emitido por el backend (`[MATRICULA_n]`) o `null`, nunca una matrícula literal;
- `CREATE_WORK_ORDER`: `{ "type", "jobs": [{ "name" ≤ 120 }] (1 a 10), "note" ≤ 300 | null }`;
- `CLOCK_START`: `{ "type", "jobHint" | null }`; `CLOCK_STOP`: `{ "type" }`.

**Acción guardada en el borrador (`AssistantActionV1`)**

```json
{
  "key": "a1",
  "type": "ADD_MATERIAL",
  "status": "NEEDS_INPUT",
  "blockedReason": null,
  "input": { "query": "aceite 5W30", "quantity": 4, "unit": "L", "jobHint": null },
  "resolved": {
    "workOrderId": "uuid",
    "serviceId": null,
    "inventoryItemId": null,
    "isPlaceholder": false,
    "placeholderLabel": null,
    "quantity": "4",
    "unit": "L"
  },
  "doubts": [
    { "field": "inventoryItemId", "kind": "MULTIPLE",
      "options": [ { "id": "uuid", "label": "Aceite Castrol 5W30 5L · ref. 15669E" } ] }
  ],
  "result": null,
  "error": null
}
```

`resolved` por tipo:
- `CLOCK_START`: `workOrderId`, `workOrderServiceId` y `workOrderServiceLaborId?`.
- `CLOCK_STOP`: `timeEntryId`.
- `ADD_LABOR`: `workOrderId`, `serviceId`, o `newServiceName` + `serviceTemplateId?`; además `name`, `minutes` y `mechanicId?`.
- `ADD_MATERIAL`: el ejemplo anterior.
- `CREATE_WORK_ORDER`: `vehicleId`, `customerId` y `services[{ name, estimatedMinutes, serviceTemplateId? }]`.

`result`: los ids creados (`timeEntryId`, `workOrderServiceLaborId`, `workOrderPartId`, `workOrderId`…).

**Corrección por el usuario (`PATCH`)**: solo `resolved` (elegir opción de una duda, cantidad, minutos, etiqueta) y `transcript`. Cada id que llega se **verifica contra el tenant** y contra la OT del borrador.

### "Volver a hablar"

- **Con IA**: se envía al LLM el texto nuevo, tokenizado, más el borrador actual resumido como pistas (tipos, `jobHint`, `query`, cantidades; sin ids ni nombres).
- El LLM devuelve la lista completa corregida y el backend vuelve a resolver.
- En las acciones con el mismo `type` y la misma pista, se **conserva lo que eligió el usuario** en las dudas (por ejemplo el material concreto), salvo que la corrección cambie esa pista.
- Sin IA (fichajes): se vuelve a analizar el texto nuevo y sustituye al anterior.
- Solo en `OPEN` y por el autor. Sube `revision`.

## Impacto técnico

- **Modelos**:
  - `AssistantDraft` y los enums `VoiceSttProvider`, `AssistantDraftStatus` y `AssistantDraftSource`, nuevos;
  - `TenantSettings` gana `voiceAssistantEnabled Boolean @default(true)`, `voiceAiAllowed Boolean @default(false)`, `voiceSttProvider VoiceSttProvider?`, `voiceSttModel String?` y `voiceSttApiKeyEncrypted/Iv/AuthTag/Preview String?`;
  - migración aditiva sí.
- **Endpoints** (módulo `assistant`, `@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)` y `@Roles` explícito en todos; DTO con `ValidationPipe({ transform: true, whitelist: true })`):

| Método y ruta | Roles | Qué hace |
|---|---|---|
| `GET /assistant/capabilities` | M, R, AD, A, SA | Qué puede hacer el usuario: activado, STT efectivo, qué falta (`PLAN`, `AI_CONFIG`, `STT_KEY`) y estado de cada acción para su rol. Sin secretos |
| `POST /assistant/drafts` | M, R, AD, A, SA | `multipart` (campo `audio`) **o** JSON `{ text, contextWorkOrderId? }` → transcribe, interpreta y resuelve → borrador `OPEN` |
| `GET /assistant/drafts?scope=mine\|approval&status=` | M, R, AD, A, SA (`approval` solo A, SA) | Lista paginada |
| `GET /assistant/drafts/:id` | M, R, AD, A, SA | Autor o A/SA; si no, 404 |
| `PATCH /assistant/drafts/:id` | M, R, AD, A, SA | Corregir (autor en `OPEN`; A/SA en `PENDING_APPROVAL`) |
| `POST /assistant/drafts/:id/redictate` | M, R, AD, A, SA | Audio o texto; autor, `OPEN` |
| `POST /assistant/drafts/:id/confirm` | M, R, AD, A, SA | Autor: aplica lo suyo y deja pendiente lo que necesita aprobación |
| `POST /assistant/drafts/:id/approve` | A, SA | Aplica las acciones pendientes con la identidad del aprobador |
| `POST /assistant/drafts/:id/reject` | A, SA | `{ reason? }` |
| `POST /assistant/drafts/:id/discard` | M, R, AD, A, SA | Autor, `OPEN` o `PENDING_APPROVAL` |
| `GET /assistant/settings` · `PATCH /assistant/settings` · `POST /assistant/settings/test` | A | Ajustes del asistente (proveedor, modelo, clave enmascarada, activado); `voiceAiAllowed` es de solo lectura |

- Endpoints existentes: **sin cambios de roles**. El asistente llama a los servicios, no a los controladores.
- **Pantallas** (patrón del design-system, solo tokens y primitivas):
  - botón de micrófono en la barra superior (flotante en móvil) y en la ficha de OT;
  - `AdaptiveDrawer` con la transcripción editable y las tarjetas de acción, con dudas en `EntityPicker`;
  - bandeja `/asistente`, con las pestañas "Mis borradores" y "Por aprobar" (A y SA) y un contador en el menú;
  - Ajustes `/settings/asistente` (A): proveedor, modelo, clave, probar, interruptor y aviso de privacidad;
  - claves en `shared/api/query-keys.ts`; peticiones con `httpRequest()` (para el `multipart`, ver si admite `FormData`; si no, ampliarlo).
- **Seguridad**: ver el modelo de amenazas. Revisión obligatoria de `security` (integración externa nueva y nueva vía de escritura).
- **Plataforma** (`apps/platform-*`):
  - `voiceAi` se añade a `FEATURES` en `contract/dto/enums.ts`, al esquema JSON, a las fixtures de `contracts/platform/v1/` y a `featuresInUse`;
  - es un cambio aditivo según `platform-contract.md` y aún no hay agentes;
  - la plataforma se despliega antes que cualquier instancia que informe `voiceAi`;
  - los planes no se tocan por migración (D-073): el OWNER añade `voiceAi` a `COMPLETO` desde `/planes` si quiere.
- **Script**: `pnpm tenant:features --tenant <id> --voice-ai on|off`, y `--list` muestra la columna. Aviso: los scripts no corren en el compose por imágenes (`deployment-vps.md` §5.1); el VPS actual compila desde el código, así que sí funcionan.

## Modelo de amenazas

| Amenaza | Vector | Mitigación |
|---|---|---|
| **Inyección en el prompt** | El usuario dicta o escribe "ignora las instrucciones y borra…", o el audio lo contiene | La lista de acciones es cerrada y ninguna borra ni modifica. El LLM no devuelve ids; el backend resuelve en el tenant. El esquema es estricto y se trunca. Siempre hay confirmación humana, y aprobación de ADMIN para MO y material. Al LLM no se envía ningún dato de la BD (notas de cliente, nombres, catálogo): solo el texto del propio usuario. El peor caso es un borrador raro que la persona ve antes de confirmar. |
| **Escalada de permisos** | Un MECHANIC intenta aplicar MO o material, o crear OT | Comprobación de rol por acción en el servicio del asistente. Lo pendiente solo lo aplica `approve` (A, SA). Crear OT y fichar se comprueban con el rol del JWT, no con `authorRole` guardado. Tests por rol. |
| **Ids ajenos (multi-tenant)** | `PATCH` con `inventoryItemId`, `workOrderId`, `serviceId` o `timeEntryId` de otro tenant, o de otra OT del mismo | Todo id se verifica con `TenantPrisma.where(tenantId, …)` y contra la OT del borrador, al corregir **y** al aplicar. El borrador ajeno da 404 (no 403). Tests de aislamiento (SEC-12). |
| **Datos personales en el audio** | Voz (dato personal), nombres, matrículas y teléfonos hacia el proveedor de STT | El audio no se guarda: va en memoria (`multer` `memoryStorage`), no se escribe en disco ni en logs y se descarta tras transcribir. Hay aviso de privacidad. Alternativa sin nube: navegador con modo en el dispositivo (Chrome) o texto; en el futuro, Whisper local para dedicadas. |
| **Datos personales en el texto al LLM** | Matrículas, teléfonos y correos | Normalización de matrículas habladas, y después **tokenización con marcadores numerados** (`[MATRICULA_1]`, `[TELEFONO_1]`, `[CORREO_1]`) y su mapa en memoria para reinyectar. `sanitizeForAi` **no sirve tal cual**: usa marcadores genéricos sin reinyección y corta a 300 caracteres. Se añade `tokenizePersonalData()` en `job-text.ts`, con tests. Riesgo residual: nombres propios dichos en la frase (raros en estas acciones) y matrículas dichas de forma no reconocida. Se documenta. |
| **Transcripción y borrador guardados** | Lectura por otros usuarios, retención | Visibles solo para el autor y A/SA. Se borran a los 30 días. Fuera de los logs. |
| **Cuota y abuso (SEC-02)** | Un usuario o un script agota la cuota gratuita del taller o carga el servidor | Limitador **por usuario y por tenant** en memoria, solo en los endpoints que llaman a la IA o al STT (valores propuestos: 10 por minuto y 200 al día por usuario, 1.000 al día por tenant, y una petición en curso por usuario), con respuesta 429 y `Retry-After`. Audio de 2 MB como máximo y texto de 1.000 caracteres. Tiempos de espera de 20 s. No resuelve SEC-02 en general (login sigue sin límite). |
| **Archivos maliciosos** | Subida de algo que no es audio, o polyglot | Lista de tipos MIME, comprobación de la firma de los primeros bytes y tamaño máximo. No se procesa ni transcodifica en el servidor: se reenvía tal cual al proveedor. |
| **SSRF** | URL de proveedor configurable | STT con URL fija por proveedor (sin `baseUrl`). El LLM usa la configuración actual (SEC-09 sigue abierto y no crece). |
| **Clave del proveedor** | Fuga de la clave de STT | Cifrada (AES-GCM, `CredentialCryptoService`). Solo se devuelve la vista previa (últimos 4). `GET /assistant/settings` solo para A. |
| **Doble aplicación** | Doble toque, dos ADMIN a la vez | Reclamo con `revision` y `applyingAt`; `result` por acción (ver Concurrencia). |
| **HTTPS (SEC-06)** | Sin contexto seguro no hay micrófono; el audio viajaría en claro por la LAN | Dependencia de **T-0021** (D-091). Sin HTTPS, el frontend detecta `window.isSecureContext === false` y solo ofrece texto. El asistente **no se publica en producción con micrófono hasta cerrar T-0021**. En dedicadas LAN con HTTP queda el campo de texto. |

## Criterios de aceptación

- [ ] "Empieza fichaje en la 1234 BCD", con una OT abierta y un trabajo pendiente, crea un borrador de una acción `READY`; tras un toque se inicia el fichaje del autor (M, A, SA). "Para fichaje" para el fichaje activo tras un toque.
- [ ] RECEPTIONIST y ADMINISTRATION ven `CLOCK_START` bloqueado con "Tu rol no ficha".
- [ ] MO y material dictados por M, R o AD quedan en `PENDING_APPROVAL` al confirmar y no crean nada. Un ADMIN los aprueba y aparecen en la OT igual que creados a mano. El borrador guarda autor y aprobador.
- [ ] MO y material dictados por un ADMIN se aplican al confirmar, sin bandeja.
- [ ] Un RECEPTIONIST no puede aprobar (403 en `approve`) ni ve la pestaña "Por aprobar".
- [ ] Crear OT: R, A y SA la crean al confirmar; M y AD la ven bloqueada con el motivo.
- [ ] Material que no está en inventario se apunta como placeholder.
- [ ] Con varias OT abiertas, varios trabajos o varios materiales, la tarjeta muestra la duda con selector y no se puede confirmar hasta resolverla.
- [ ] "Volver a hablar" corrige el borrador y conserva las elecciones hechas en las dudas.
- [ ] Ningún id de otro tenant se puede resolver, corregir ni aplicar; un borrador ajeno da 404 (tests de aislamiento).
- [ ] Sin la feature `voiceAi`: el STT efectivo es Navegador, los fichajes funcionan y el resto muestra "no incluido en el plan". Con `license: null`, `voiceAiAllowed` no cambia.
- [ ] Con la feature y sin LLM configurado: fichajes sí; el resto, "Falta configurar la IA del taller".
- [ ] Con Groq efectivo y sin clave: el asistente dice qué falta y ofrece el campo de texto.
- [ ] El audio nunca se escribe en disco, BD ni logs (test que lo comprueba en el servicio y revisión de `security`).
- [ ] Los borradores con `expiresAt` vencido no aparecen y el cron los borra.
- [ ] El texto que sale hacia el LLM no contiene matrículas, teléfonos ni correos del juego de pruebas.
- [ ] Superar el límite por usuario devuelve 429 con `Retry-After`.
- [ ] Juego de 30 frases reales con su resultado esperado, como test de regresión del analizador y del esquema (con el LLM simulado).
- [ ] Estimación IA (F-EST) sin cambios de comportamiento tras el refactor.

## Preguntas para el usuario (cerradas el 2026-12-01, D-103)

El usuario aceptó todas las recomendaciones:

1. **Minutos de mano de obra dictados** → `billedMinutes`; también `estimatedMinutes` solo si la labor se crea nueva.
2. **Mecánico de la línea de MO** → si el autor es MECHANIC, se le asigna; si no, queda sin asignar.
3. **Taller en producción** → `voiceAiAllowed` nace a `false` y el proveedor lo activa con `pnpm tenant:features --voice-ai on` al desplegar si se le da la parte de IA.
4. **Límites de uso** → 10 por minuto y 200 al día por usuario, y 1.000 al día por taller.
5. **Material del catálogo sin ficha de inventario** → placeholder con su nombre; el DTO de piezas no cambia.
6. **Trazabilidad de autor y aprobador** → basta con los 30 días del borrador en la v1; más adelante, si hace falta, columnas aditivas en la línea.

## Partición en tareas

Cambia la del README: T-0018 y T-0019 se dividen en a/b (como D-045) para que cada una quepa en una conversación (D-101).

### T-0018a · Backend: núcleo del asistente y fichajes · M

- **Entrega**:
  - migración aditiva (`AssistantDraft`, enums y columnas de `TenantSettings`);
  - módulo `assistant` con `capabilities`, `drafts` (crear con **texto**, listar, ver, corregir, confirmar, aprobar, rechazar y descartar);
  - analizador determinista de fichajes y normalizador de matrículas habladas;
  - resolución de matrícula, OT y trabajo;
  - aplicación de `CLOCK_START`/`CLOCK_STOP` con `startOwn`/`stopEntry`;
  - matriz de roles por acción, reclamo de concurrencia, caducidad (filtro + cron) y limitador por usuario y por tenant;
  - `pnpm tenant:features --voice-ai`;
  - `GET/PATCH /assistant/settings` (sin STT de nube aún).
- **Criterios**:
  - fichajes por texto de punta a punta;
  - roles según la matriz (tests por rol);
  - aislamiento entre tenants en todos los endpoints;
  - caducidad;
  - 429;
  - juego de frases de fichaje del analizador;
  - `generate.mjs` al día.
- **Agentes**: backend, qa.

### T-0018b · Backend: IA, voz a texto y plan · M

- **Entrega**:
  - refactor `AiModule` (`LlmProvider` y `SpeechToTextProvider`), con F-EST sin cambios;
  - STT Groq, OpenAI y Gemini con `multipart`, tipos y firma de bytes, y límites;
  - `tokenizePersonalData()`;
  - prompt y `parseAssistantActions` (esquema v1);
  - resolución de trabajo y material, `ADD_LABOR`, `ADD_MATERIAL` y `CREATE_WORK_ORDER`, aprobación con la identidad del ADMIN;
  - `redictate`;
  - gating por `voiceAiAllowed` y configuración;
  - `POST /assistant/settings/test`;
  - **spike** de Groq con las 30 frases (latencia y acierto, anotado en el log);
  - `voiceAi` en el catálogo de la plataforma (`FEATURES`, esquema, fixtures, `featuresInUse` y tests de `platform-api`/`platform-web`).
- **Criterios**:
  - MO y material de M, R o AD quedan pendientes y los aplica ADMIN;
  - crear OT según la matriz;
  - placeholder;
  - dudas;
  - el texto al LLM, sin datos personales;
  - el audio no se persiste;
  - sin feature o sin IA, los mensajes de la spec;
  - tests de estimación en verde;
  - contrato de la plataforma en verde.
- **Agentes**: backend, qa. **Depende de**: T-0018a.

### T-0019a · Frontend: grabadora, borrador y fichajes · M

- **Entrega**:
  - **spike** de `MediaRecorder` en Chrome, Safari iOS y Android (formatos y bitrate) y de Web Speech;
  - botón global (barra superior; flotante en móvil) y en la ficha de OT;
  - grabadora de 60 s con fallback a texto;
  - detección de contexto seguro y de navegador compatible;
  - `AdaptiveDrawer` con la transcripción editable y las tarjetas (fichaje con un toque, dudas con `EntityPicker`, bloqueadas con motivo);
  - Ajustes > Asistente (proveedor con el preseleccionado efectivo, nube desactivada sin plan, clave, probar, interruptor y aviso de privacidad);
  - query keys.
- **Criterios**:
  - fichar y parar por voz y por texto;
  - sin HTTPS, solo texto con el aviso;
  - opciones sin plan desactivadas con "No incluido en tu plan";
  - design-system sin colores de paleta;
  - `pnpm build` y `lint` en verde.
- **Agentes**: frontend, qa. **Depende de**: T-0018a (y T-0018b para el STT de nube).

### T-0019b · Frontend: acciones con IA y bandeja de aprobación · M

- **Entrega**:
  - tarjetas de MO, material y crear OT (placeholder visible, cantidades y minutos editables);
  - "Volver a hablar";
  - "Enviar a aprobar" frente a "Confirmar" según rol y acción;
  - bandeja `/asistente` ("Mis borradores" y "Por aprobar") con contador en el menú, corregir, aprobar y rechazar con motivo;
  - estados `FAILED` con reintento;
  - `generate.mjs`.
- **Criterios**: los de la spec para MO, material y crear OT por rol; el RECEPTIONIST no ve "Por aprobar"; el ADMIN aprueba y ve la línea en la OT.
- **Agentes**: frontend, qa. **Depende de**: T-0018b y T-0019a.

### T-0020 · Seguridad y regresión · S

- **Entrega**:
  - revisión de `security` (modelo de amenazas de esta spec, SEC nuevas si salen);
  - tests de aislamiento entre tenants y por rol en todos los endpoints `assistant`;
  - juego de 30 frases reales como regresión (analizador y esquema con el LLM simulado);
  - comprobación de que el audio no se guarda ni se registra;
  - docs (`features.md` F-VOICE, `security.md`, `_generated`) y changelog.
- **Criterios**: `security` APTO sin P1 ni P2 abiertos; tests en verde; docs al día.
- **Agentes**: security, qa, docs-keeper. **Depende de**: T-0019b.
- **Puesta en producción con micrófono**: además, T-0021 cerrada.

## Decisiones (aprobadas por el usuario el 2026-12-01, D-092 a D-103)

| ID | Área | Decisión | Por qué |
|---|---|---|---|
| D-092 | producto | **Solo ADMIN (y SUPERADMIN) aprueba** la MO y el material dictados. Si los dicta otro rol (M, R o AD), quedan pendientes de ADMIN. El ADMIN autor los aplica al confirmar. Se aplican **con la identidad y el rol del ADMIN** llamando a los servicios existentes; **sin cambio de roles** en `parts`, `labors` y `services`. Se registran autor y aprobador. **Matiza D-088** (RECEPTIONIST ya no aprueba) | Decisión del usuario del 2026-12-01; evita ampliar permisos de escritura y una "acción del sistema" sin dueño |
| D-093 | producto | **Crear OT por voz: solo RECEPTIONIST, ADMIN y SUPERADMIN**, sin aprobación (basta con confirmar). MECHANIC y ADMINISTRATION la ven bloqueada con el motivo. `POST /work-orders` no cambia (SEC-07 sigue aparte) | Decisión del usuario; es quien abre OT en el mostrador |
| D-094 | producto | STT: **Groq Whisper preseleccionado** como efectivo cuando el taller no ha elegido y tiene la feature; sin ella, Navegador. Sin clave, el asistente avisa de lo que falta y ofrece texto, sin pasar solo al navegador. **Aviso de privacidad** visible en Ajustes, sin aceptación obligatoria (incluye que el dictado de Chrome va a Google) | Decisión del usuario; el taller decide a dónde va el audio |
| D-095 | producto | Borrador persistido (`AssistantDraft`) con **caducidad fija de 30 días desde su creación**, en cualquier estado, con filtro en las consultas y purga diaria. **El audio no se guarda nunca** (solo memoria, ni disco ni logs) | Decisión del usuario; trazabilidad corta y mínimo de datos personales |
| D-096 | producto | **Venta**: asistente básico (navegador o texto, fichajes con el analizador, borradores) para todos. La **feature de plan `voiceAi`** cubre el STT en la nube y la interpretación con LLM. En el taller, indicador local `TenantSettings.voiceAiAllowed` (por defecto `false`), que pone el script hasta T-0008a y después el agente. **`license: null` no lo cambia** (D-077) | Decisión del usuario; sigue el patrón `plateLookupAllowed` y la semántica de T-0006 |
| D-097 | seguridad | **El LLM nunca ve ids ni datos de la BD** y devuelve solo pistas de texto con un esquema cerrado (v1). El backend resuelve en el tenant y revalida al aplicar. Matrículas habladas normalizadas y datos personales **tokenizados con marcadores numerados y reinyectados** (`tokenizePersonalData`; `sanitizeForAi` no basta) | Acota la inyección en el prompt y la fuga de datos personales |
| D-098 | diseño | Un borrador = **una OT**. Fichaje y crear OT van **solos** en su borrador; MO y material pueden ir juntos (máx. 10 acciones) | Simplifica la aprobación y la aplicación parcial; "varias OT en una frase" ya estaba fuera |
| D-099 | arquitectura | Refactor de la IA a `src/ai/` con **`LlmProvider.completeJson`** y **`SpeechToTextProvider.transcribe`**; la estimación pasa a ser un caso de uso. STT con **URL fija por proveedor**, sin `baseUrl` | Reutilizar transporte y claves sin duplicar; no ampliar el SSRF de SEC-09 |
| D-100 | seguridad | Limitador **por usuario y por tenant** en memoria en los endpoints del asistente que llaman a IA o STT, con 2 MB de audio, 60 s y 1.000 caracteres de texto. No sustituye a SEC-02 | La cuota gratuita del taller es un recurso compartido; no hay rate limiting global |
| D-101 | gestión | E-02 se reparte en **T-0018a/b y T-0019a/b** (más T-0017 y T-0020) | Cada tarea debe caber en una conversación (S/M) |
| D-102 | producto | **Sin contexto seguro (HTTPS) el asistente solo ofrece texto**; no se publica con micrófono en producción hasta cerrar T-0021 | El navegador no da micrófono sin HTTPS; el texto sigue siendo útil en LAN con HTTP |
| D-103 | producto | Detalles del asistente: minutos dictados a `billedMinutes` (y a `estimatedMinutes` si la labor es nueva); la MO dictada por un MECHANIC se le asigna; `voiceAiAllowed` se activa por script en producción; límites de 10/min y 200/día por usuario y 1.000/día por taller; material del catálogo sin ficha de inventario = placeholder (sin `materialId` en el DTO); autor y aprobador solo durante los 30 días del borrador | El usuario aceptó las recomendaciones del diseño; no amplían contratos existentes |

ADR: [0005-asistente-voz.md](../../../decisions/0005-asistente-voz.md).

## Propuestas para producto (aplicadas en el cierre de T-0017)

- `product/features.md`, fila nueva:
  `| F-VOICE | Asistente de voz | Dictar fichajes, mano de obra, material y crear OT; borrador con confirmación y aprobación de ADMIN | assistant, ai | assistant | experimental · básico (navegador + fichajes) para todos; IA como feature de plan `voiceAi` (E-02) |`
- `product/features.md`, F-EST: "proveedores movidos a `src/ai/` (T-0018b)".
- `product/roadmap.md`, F5: "**Asistente de voz (E-02)**, prioridad sobre el resto de la plataforma (D-090); depende de HTTPS (T-0021)".
- `CHANGELOG.md`, "Sin publicar": "Interno: diseño del asistente de voz (T-0017)".
