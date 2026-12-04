---
id: T-0028
titulo: Asistente con la IA caída o saturada, tiempo por defecto y cierre con aviso
fase: F5-features
tipo: bug
feature: F-VOICE
prioridad: P1
estado: preparado
creado: 2026-12-04
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa]
rama: hotfix/T-0028-asistente-ia-no-disponible
depende_de: []
---

# T-0028 · Asistente con la IA caída o saturada, tiempo por defecto y cierre con aviso

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0028`.
¿Por qué esta configuración? Son cuatro arreglos pequeños en back y front, sobre producción (v0.4.0) y como **hotfix desde `main`** (D-188). Lleva `backend`, `frontend` y `qa`; no toca auth, roles ni tenant, así que va sin `security`.

## Objetivo

En producción (v0.4.0, 2026-12-04), un «crear cita» por voz bien transcrito acabó en «La IA no devolvió una respuesta que se pueda usar». El log del backend decía `Respuesta inesperada de la IA: estado 503`: Gemini estaba saturado. Ni se reintentó ni se avisó con un mensaje claro.

Esta tarea entrega cuatro cosas:
1. Los fallos de la IA quedan bien clasificados y se reintentan.
2. Si falla solo la estimación de tiempo, la frase no se pierde.
3. La tarjeta del borrador se puede leer entera en el móvil.
4. Al confirmar, el panel se cierra con un aviso no invasivo.

## Contexto mínimo (leer solo esto)

- `apps/backend/src/ai/lib/http.ts:39-71` — `errorForStatus`: todo estado no reconocido (500, 502, 503, 504) acaba en `BAD_RESPONSE`. `fetchWithTimeout` no reintenta.
- `apps/backend/src/ai/ai.types.ts:8-17` — `AiErrorKind` (no existe un tipo «no disponible»).
- `apps/backend/src/ai/providers/gemini.provider.ts`, `openai-compatible.provider.ts` — LLM; `openai-whisper.provider.ts` y `assistant/lib/stt-errors.ts` — voz a texto.
- `apps/backend/src/assistant/assistant-interpreter.service.ts:57-70,183-201` — mensajes `FAILURE_NOTICE` y la llamada al LLM (20 s de tiempo máximo y 1.024 tokens).
- `apps/backend/src/assistant/assistant-appointment.resolver.ts:1150-1182` — estimación de los minutos de la cita: si falla, el trabajo queda con duda `MISSING` en `jobs[i].estimatedMinutes`.
- `apps/backend/src/estimations/estimations.service.ts:77-170` — estimador (histórico → IA → plantilla); usa la misma configuración de IA del taller.
- `apps/frontend/src/features/assistant/components/assistant-panel.tsx:18-27,84-120` — pasos `review` y `done` («Orden aplicada») y pie con los botones.
- `apps/frontend/src/shared/ui/adaptive-drawer.tsx` — mide la altura del pie (`footerHeight`) y el teclado; en móvil el final del contenido queda debajo de los botones.
- `docs/architecture/design-system.md` — no hay componente de aviso tipo *toast* (ver decisión abierta 1).

## Requisitos / criterios de aceptación

### A. Clasificar los fallos de la IA y reintentar (backend, D-185)

- [ ] Nuevo tipo `UNAVAILABLE` en `AiErrorKind` para 500, 502, 503 y 504. Un estado sin clasificar deja de ser `BAD_RESPONSE`, que queda solo para una respuesta 2xx ilegible (JSON roto o formato inesperado).
- [ ] **Reintentar 3 veces** (4 intentos en total) antes de dar el error, con espera creciente (por ejemplo 0,5 s, 1 s y 2 s, con algo de aleatoriedad), en `UNAVAILABLE`, `NETWORK` y `BAD_RESPONSE`.
  - **No** se reintentan `AUTH`, `CONFIG`, `QUOTA` (la cuota agotada no se arregla en segundos; si llega `Retry-After` ≤ 2 s, se admite un único reintento), `UNSUPPORTED_AUDIO`, `TOO_LARGE` ni `EMPTY`.
  - `TIMEOUT` se reintenta solo si queda tiempo en el presupuesto total.
- [ ] **Presupuesto total**: el reintento no puede pasar de unos 30 s por llamada (contando los intentos). El tiempo de cada intento se ajusta al presupuesto que queda para no dejar colgado el panel. Se documenta el valor elegido.
- [ ] Vale para todas las llamadas a la IA: interpretar la frase (asistente), estimar tiempos (estimaciones) y voz a texto (Groq, OpenAI, Gemini), con un único sitio para el reintento (en `ai/lib/http.ts` o en una envoltura común), sin duplicar la lógica por proveedor.
- [ ] Un mensaje claro por tipo, en el asistente y en Ajustes > «Probar». Por ejemplo:
  - `UNAVAILABLE`: «La IA no está disponible ahora mismo (servicio saturado). Inténtalo en un momento o cambia de proveedor en Ajustes»;
  - `QUOTA`: «Se agotó la cuota gratuita de la IA»;
  - `AUTH`: «La clave de la IA no es válida»;
  - `TIMEOUT`, `NETWORK` y `BAD_RESPONSE` con su texto.

  El aviso dice **qué servicio** falló (interpretar la frase o voz a texto), para que el usuario sepa qué ajuste mirar.
- [ ] Los logs siguen sin registrar el texto, la transcripción ni el cuerpo de la respuesta (D-126): solo el tipo, el estado HTTP y el número de intentos.

### B. Si falla solo la estimación de tiempo, 1 h por defecto (backend, D-186)

Si la IA que interpreta la frase falla, no hay nada que hacer: el aviso de A y «Corregir texto», «Volver a hablar» o «Descartar».

Si la frase se interpretó bien y lo que falla es la **estimación** de los minutos de un trabajo, el borrador sigue siendo válido:

- [ ] Un trabajo sin minutos dictados cuya estimación no da resultado recibe **60 minutos por defecto**. Pasa cuando el estimador lanza un error, la IA no está disponible o no hay sugerencia (`suggestion: null`) en histórico, IA ni plantilla. El trabajo:
  - lleva `source` nuevo `DEFAULT` (o el que encaje en el tipo existente);
  - deja de generar la duda `MISSING` en `jobs[i].estimatedMinutes`;
  - lleva el aviso «Tiempo por defecto (1 h): la estimación no estaba disponible. Puedes cambiarlo».
- [ ] La cita se puede confirmar si el resto de datos están bien. Los huecos propuestos se calculan con esos 60 minutos.
- [ ] Mismo criterio en todas las acciones que estiman minutos en el asistente. Hoy solo es `CREATE_APPOINTMENT`; `ADD_APPOINTMENT_JOBS` también, si estima. Comprobar con `grep` de `estimations.estimate` en `src/assistant`.
- [ ] El minuto por defecto es una constante con nombre (`DEFAULT_JOB_MINUTES = 60`), no un número suelto.
- [ ] En el frontend, el trabajo muestra «1 h · por defecto» con el aviso y el campo de minutos editable, como hoy con los estimados.

### C. La tarjeta se lee entera en el móvil (frontend)

- [ ] En «Revisa la orden», en el móvil (captura del usuario, iOS con Chrome), el final de la tarjeta («Trabajos», «Editar datos») queda **tapado** por el pie con «Confirmar», «Volver a hablar», «Corregir texto» y «Descartar», y no se puede llegar a él con scroll. Hay que poder hacer scroll hasta el último control de la tarjeta, con un margen por encima del pie.
- [ ] Corregirlo en `AdaptiveDrawer`, no solo en el asistente: el resto de paneles con pie también lo usan. Revisar el cálculo con `footerHeight`, el área segura (`env(safe-area-inset-bottom)`), la barra inferior del navegador y el teclado abierto.
- [ ] Comprobar a 375×667 y 390×844, con y sin teclado, en el borrador de cita (la tarjeta más larga) y en el de crear OT.

### D. Confirmar cierra el panel con un aviso (frontend, D-187)

- [ ] Al confirmar (o al aprobar en la bandeja) con **todas** las acciones aplicadas, el panel **se cierra** y aparece un aviso **verde, no invasivo** que se va solo (unos 4 s) y dice qué se ha hecho, por ejemplo:
  - «Cita creada: lunes 7 de diciembre, 09:00 · 7958 BDD»;
  - «Orden de trabajo creada»;
  - «Fichaje iniciado en 1234 BCD»;
  - «Mano de obra añadida».

  Si hay varias acciones, se resumen («2 acciones aplicadas»). Si la acción tiene enlace natural (la cita o la OT), el aviso lleva «Ver».
- [ ] La vista «Orden aplicada» desaparece en ese caso.
- [ ] **Si algo no se aplicó, el panel no se cierra.** Cubre una acción `FAILED`, bloqueada o con error: se queda abierto con la tarjeta y su error, como hoy, para corregir o reintentar.
- [ ] **Si queda pendiente de aprobación** (MO o material dictados por quien no es ADMIN, D-092), se cierra igual con un aviso neutro o informativo: «Enviado al administrador para aprobar».
- [ ] El aviso sale de un **componente compartido** del sistema de diseño (tokens semánticos, accesible con `role="status"` / `aria-live="polite"`, cerrable), no de un `div` suelto en el asistente. Se documenta en `docs/architecture/design-system.md`.
- [ ] Las queries afectadas se invalidan como hoy (agenda, OT, fichajes, bandeja), para que lo creado se vea al cerrar.

### Tests y docs

- [ ] Backend (cada bug, su test; regla 8):
  - `errorForStatus` con 500, 502, 503 y 504 → `UNAVAILABLE`.
  - Reintento: 503, 503 y 200 → éxito al tercer intento; 4 × 503 → `UNAVAILABLE` tras 4 intentos; 401 → sin reintento.
  - Presupuesto total respetado (con temporizadores falsos).
  - La interpretación con 503 persistente da el aviso nuevo.
  - La cita con estimador caído recibe 60 min, sin duda `MISSING`, se puede confirmar y lleva el aviso.
- [ ] Frontend: `pnpm build` y `pnpm lint` sin errores nuevos. Sin Vitest (D-132): prueba manual guiada de C y D en el navegador, a anchura de móvil.
- [ ] Docs:
  - `docs/architecture/backend.md` (IA: tipos de error y reintento);
  - `docs/architecture/design-system.md` (aviso);
  - `docs/product/features.md` F-VOICE (tiempo por defecto, cierre con aviso);
  - `node scripts/docs/generate.mjs` si cambian los controllers o el `router.tsx`.
- [ ] Changelog (en `main` y llevado a `dev` con el merge):
  - Correcciones: «El asistente reintenta cuando la IA está saturada y, si sigue sin responder, lo dice claramente».
  - Correcciones: «En el móvil ya se ve la tarjeta entera del asistente; los botones no tapan "Editar datos"».
  - Mejoras: «Si la IA no puede estimar el tiempo de un trabajo, el asistente pone 1 h y deja crear la cita».
  - Mejoras: «Al confirmar, el panel del asistente se cierra y un aviso en verde confirma lo que se ha hecho».

## Fuera de alcance

- Cambiar de proveedor de IA de forma automática (por ejemplo, de Gemini a Groq si Gemini cae). El usuario ya pasó a Groq a mano; un respaldo automático es una tarea aparte.
- T-0027 (extraer datos de la frase y control manual por dato), que es la «edición rápida» de la que habla el usuario. Esta tarea solo pone 1 h por defecto.
- El tope de 1.024 tokens del LLM (`LLM_MAX_OUTPUT_TOKENS`), con modelos que razonan. Se descartó como causa de este fallo. Si al probar aparece un corte (`finishReason: MAX_TOKENS` en Gemini), se anota en el log y se abre otra tarea.
- Nada de roles, tenant ni permisos.

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **Componente de aviso (*toast*).** No hay ninguno en el front del taller. Las opciones:
   - (a) uno propio, pequeño, en `shared/ui/`, sin dependencias nuevas;
   - (b) añadir `sonner` o `@radix-ui/react-toast`.

   **Recomendado (a).** Es un hotfix sobre `main` y se evita tocar `pnpm-lock.yaml`, como en D-184. Si después hacen falta más avisos en la app, se valora (b) en F2.
2. **Reintentos en «Probar» de Ajustes.** ¿«Probar» también reintenta 3 veces (tarda más, pero refleja el uso real) o prueba una sola vez y dice «saturado»? **Recomendado: una sola vez**, con el tipo de error claro, para que la prueba sea rápida.

## Plan sugerido por agente

1. **Orquestador**: crear `hotfix/T-0028-asistente-ia-no-disponible` **desde `main`** (v0.4.0) y plan con las respuestas a las decisiones abiertas.
2. **backend**: A (tipos, reintento común y mensajes) y B (60 min por defecto), con sus tests.
3. **frontend**: C (`AdaptiveDrawer`) y D (aviso compartido, cierre del panel y textos de B y A).
4. **qa**: tests de A y B, prueba guiada de C y D a anchura de móvil, y suites del módulo (`ai`, `assistant`, `estimations`, `settings`).
5. **Cierre**: log, decisiones, changelog y merge en `main` **y** en `dev`. Tag `v0.4.1` solo con OK del usuario; el push lo hace el usuario.

## Verificación

```bash
cd apps/backend && pnpm test -- src/ai src/assistant src/estimations src/settings
cd apps/backend && pnpm build
cd apps/frontend && pnpm lint && pnpm build
node scripts/docs/generate.mjs --check
```

Antes de pedir la aprobación final:
- Levantar los stacks en local con Docker (borrando la ejecución anterior).
- Dar al usuario los comandos y el guion de prueba: frase de cita con una clave de IA inválida para el estimador o simulando 503, el panel a anchura de móvil y confirmar para ver el aviso.
- Tras desplegar `v0.4.1`, el usuario lo comprueba en el móvil por `https://gestion.lopezmilan.es`.
