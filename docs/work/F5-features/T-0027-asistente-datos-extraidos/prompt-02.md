---
id: T-0027
titulo: Frontend: frase con badges, datos editables y «Parar dictado» que interpreta solo (T-0027b)
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: preparado
creado: 2026-12-05
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [frontend, qa, docs-keeper]
rama: feat/T-0027b-asistente-badges-editables
depende_de: [T-0027a]
---

# T-0027b · Frontend: frase con badges, datos editables y «Parar dictado» que interpreta solo

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0027` (esta parte, `prompt-02.md`).
¿Por qué esta configuración? Es un rediseño de la pantalla de revisión del asistente: toca mucho el panel y las diez tarjetas, y conviene ver el plan y una maqueta antes de programar.

**Antes de empezar:** T-0027a (el backend que devuelve `entities`) y T-0028 (aviso al confirmar, panel que no tapa la tarjeta) deben estar mergeadas en `dev`.

## Objetivo

Cuando el asistente entiende la frase, la pantalla «Revisa la orden» deja de ser un texto plano seguido de tarjetas con «Editar datos». Pasa a ser:

1. **La frase interpretada**, con cada dato relevante marcado como un **badge de color según su tipo** (matrícula, día y hora, trabajo, duración, cantidad, persona, teléfono, mecánico, estado…), como en las capturas que dio el usuario (texto corrido con píldoras de color con icono).
2. **Debajo, la lista de los mismos badges.** Al pulsar uno (en la frase o en la lista) se abre **el control adecuado a su tipo** para cambiarlo a mano.
3. La acción que se confirma usa **siempre los datos ya modificados**.
4. **«Parar dictado» interpreta solo**, sin pulsar «Interpretar orden».

## Contexto mínimo (leer solo esto)

- `prompt.md` de esta carpeta (T-0027a): contrato de `entities` (`kind`, `field`, `start`, `end`, `source`, `label`, `status`) y catálogo por acción
- `docs/work/F5-features/E-02-asistente-voz/T-0025-frontend-tarjetas-cita/log.md` — tabla de controles actuales por acción (D-161); lo que hay que reutilizar
- `apps/frontend/src/features/assistant/components/review-step.tsx:1-70` — «Has dicho» + `ActionList`
- `apps/frontend/src/features/assistant/components/edit-details.tsx` — «Editar datos» (queda sustituido)
- `apps/frontend/src/features/assistant/components/*-action-card.tsx` (diez tarjetas) y los controles sueltos: `vehicle-chooser`, `jobs-editor`, `minutes-field`, `slot-picker`, `mechanic-select`, `contact-fields`, `job-select`, `material-chooser`, `clock-target-select`, `choice-list`, `doubt-picker`
- `apps/frontend/src/features/assistant/lib/draft-edits.ts`, `appointment-edits.ts`, `target-edits.ts` — los `patch` que ya construyen cada cambio
- `apps/frontend/src/features/assistant/components/mic-controls.tsx:12-56`, `hooks/use-assistant-flow.ts:162-181`, `hooks/use-browser-dictation.ts:28,73-95` — «Parar dictado» y envío del texto
- `apps/frontend/src/features/assistant/components/draft-detail-panel.tsx` — el detalle de la bandeja (mismas tarjetas, para el ADMIN)
- `apps/frontend/src/index.css:30-57` y `docs/architecture/design-system.md` — tokens disponibles y reglas (solo tokens semánticos, regla 4)

## Requisitos / criterios de aceptación

### A. La frase con badges (D-221)

- [ ] «Has dicho» muestra `draft.transcript` con los datos de `entities` con `source: 'SAID'` y posición como **badges en línea**, de un color por tipo. Un trozo sin badge se ve como texto normal.
- [ ] Cada badge lleva icono y texto (como en las capturas), **no solo color**: mismo significado para daltónicos, y `aria-label` del tipo «Matrícula: 7958 BDD. Pulsa para editar».
- [ ] Si el dato se ha editado, el badge de la frase muestra el **valor nuevo** (`label`) con una marca de «editado»; el texto original dictado sigue en la lista («Dijiste: …»).
- [ ] Mapa tipo → color + icono **cerrado y documentado**, con tokens semánticos nuevos (`--tag-*`, con modo claro y oscuro y contraste AA). Está prohibido usar colores de paleta, hex o `text-[Npx]` (regla 4). Los tipos: `PLATE`, `DAY`/`TIME`, `JOB`, `DURATION`, `QUANTITY`/`MATERIAL`, `PERSON`/`PHONE`, `MECHANIC`, `STATUS`/`APPOINTMENT`, `WORK_ORDER`, `NOTE`/`RATE`. Se agrupan en 6 a 8 colores. Decisión abierta 2.
- [ ] El componente es compartido y reutilizable: `shared/ui/` (`EntityBadge` o similar), documentado en `docs/architecture/design-system.md`.
- [ ] Una frase larga o con muchos datos no desborda ni en 375 px: salto de línea correcto y sin scroll horizontal.

### B. La lista de badges y su edición (D-221, D-222)

- [ ] Debajo de la frase, **la lista de todos los datos** de las acciones, agrupados por acción cuando hay más de una (por ejemplo «Mano de obra» y «Material»). Incluye también los `INFERRED` (1 h por defecto, mecánico propuesto, tarifa, OT elegida…) con un distintivo claro de **«deducido»**, solo en la lista y no en la frase (D-222).
- [ ] Pulsar un badge de la frase o de la lista abre **su control** (el mismo para ambos sitios) con el control propio del tipo:

  | Tipo | Control |
  |---|---|
  | Matrícula / vehículo | `VehicleChooser` (buscar vehículo, matrícula temporal, marca y modelo) |
  | OT | buscador de OT existente |
  | Trabajo | `JobSelect`, o nombre de trabajo nuevo |
  | Duración | `MinutesField` |
  | Tarifa | campo de tarifa con su validación |
  | Cantidad / unidad / material | cantidad, unidad y `MaterialChooser` |
  | Día y hora | `SlotPicker` (huecos propuestos, «Otra hora», «Sin hora») |
  | Mecánico | `MechanicSelect` |
  | Nombre y teléfono | `ContactFields` |
  | Estado de la cita | selector de estado |
  | Cita | candidatas (`AppointmentCandidates`) |
  | Nota | `CommitInput` |

  Se **reutilizan** los controles que ya existen y que ya mandan el `PATCH` correcto; no se reescriben.
- [ ] Un cambio manda el `PATCH` de siempre (`flow.patch`) y la tarjeta y la frase se actualizan con la respuesta. **Confirmar aplica la acción con los datos modificados**: se comprueba a mano por tipo de dato (ver Verificación).
- [ ] Los datos con **duda abierta** (`DOUBT`) o **aviso** (`WARNING`) se ven destacados (borde de aviso, texto «Falta…» o «Elige…»), el primero pendiente se abre solo y `Confirmar` sigue deshabilitado mientras haya algo obligatorio sin resolver, como hoy.
- [ ] Un dato que el asistente **no pudo asignar** a ninguna parte de la frase sigue saliendo en «No he entendido», como hoy.
- [ ] Un borrador que ya no está `OPEN` (pendiente de aprobar o aplicado) muestra la frase y los badges **sin** posibilidad de editar, salvo el ADMIN en la bandeja, igual que las tarjetas hoy.
- [ ] La edición funciona igual en el detalle de la bandeja (`draft-detail-panel.tsx`).

### C. Qué queda de las tarjetas (D-221)

- [ ] Se **retira** el resumen de una línea por dato y «Editar datos» (`edit-details.tsx`) de las diez tarjetas: lo sustituye la lista de badges.
- [ ] Cada tarjeta mantiene lo que **no es un dato de la frase**: el título y estado de la acción, los avisos (`warnings`), el motivo de bloqueo, el error de una acción fallida con su «Buscar de nuevo», la lista de candidatas de la cita cuando hay varias y la elección entre huecos. Si el plan propone mover la elección de hueco al badge de día y hora, se enseña en la maqueta (decisión abierta 1).
- [ ] No hay **dos sitios** para editar el mismo dato.
- [ ] Los permisos no cambian: cada rol ve y edita lo que ya podía (D-092, D-146, D-165).

### D. «Parar dictado» interpreta solo (D-224)

- [ ] Con el dictado del navegador, al pulsar «Parar dictado» se espera al texto final del reconocimiento y **se interpreta la orden sin más toques**, igual que ya hace «Parar y enviar» con el audio en la nube (que no cambia).
- [ ] Si no se oyó nada o el texto queda vacío, **no se envía** y aparece un aviso claro («No he oído nada. Inténtalo de nuevo o escríbelo»).
- [ ] La frase se puede corregir después: sigue existiendo «Corregir texto» y «Volver a hablar» en la revisión.
- [ ] El texto escrito a mano sigue necesitando «Interpretar orden».
- [ ] No se envía dos veces (toque doble en parar, y `onend` del reconocimiento tras `stop`), ni se envía si el panel se ha cerrado.
- [ ] Funciona también al corregir (`redictate`): al parar se envía como corrección.
- [ ] Probado en Chrome de escritorio y en iPhone (Chrome y Safari), donde el reconocimiento del navegador se comporta distinto.

### Accesibilidad y diseño (obligatorio)

- [ ] Solo tokens semánticos y componentes compartidos. Sin hex, sin paleta, sin `text-[Npx]`.
- [ ] Zona táctil de al menos 44 px en móvil (`min-h-11`): los badges de la frase son pequeños, por eso **la lista de debajo** es el objetivo táctil principal.
- [ ] Teclado y lector: cada badge es un botón con nombre accesible, foco visible, y el control abierto devuelve el foco al badge al cerrarse.
- [ ] Modo oscuro correcto.
- [ ] Sin Vitest (D-132): la lógica nueva (partir la frase en trozos con posiciones; el mapa tipo → color) va en `lib/` como funciones puras con tests `*.test.ts` en el estilo de los que ya existen en esa carpeta (`applied-summary.test.ts`, `appointment-edits.test.ts`). Hay que comprobar qué runner usan.

### Tests y docs

- [ ] Función pura que trocea `transcript` con `entities`: sin solapes, posiciones fuera de rango, `entities` vacío, sin tildes ni mayúsculas distintas, y una frase de 1.000 caracteres.
- [ ] Mapa de tipos → color/icono: todos los `kind` del contrato tienen uno.
- [ ] `pnpm build` y `pnpm lint` sin errores nuevos (los 16 preexistentes de react-hooks no cuentan).
- [ ] Docs: `docs/architecture/design-system.md` (tokens `--tag-*` y `EntityBadge`), `docs/architecture/frontend.md`, `docs/product/features.md` F-VOICE y `node scripts/docs/generate.mjs`.
- [ ] Changelog:
  - Mejoras: «El asistente de voz marca en tu frase los datos que ha entendido (matrícula, día, trabajo, cantidad…) y puedes cambiar cada uno con un toque».
  - Mejoras: «Al parar el dictado del navegador, el asistente interpreta la orden sin pulsar nada más».

## Fuera de alcance

- Cambios de backend (T-0027a) y del esquema del LLM.
- Buscador de citas y de artículos del inventario para R y AD (propuestas de backend aparte).
- Edición del texto dentro de la frase (arrastrar o seleccionar trozos para crear badges a mano).
- Cambiar el flujo del audio en la nube («Parar y enviar» ya interpreta solo).
- Presupuestos.

## Decisiones abiertas (preguntar al usuario antes de implementar)

1. **Dónde se abre el control de un badge.** (a) **En línea**, debajo de la lista de badges, con «Listo» para cerrarlo; (b) en un popover; (c) en una hoja inferior sobre el panel. **Recomendado (a)**: el panel ya es un panel inferior y un popover o una hoja encima de otra da problemas con el teclado en iPhone. Con esta decisión, también se decide si la elección de hueco se queda en la tarjeta o pasa al badge «día y hora».
2. **Los colores.** Hacen falta 6 a 8 tonos con significado (la paleta actual solo tiene info, success, warning, danger, primary y 5 de gráficos). **Recomendado**: tokens nuevos `--tag-1…8` con valores claro y oscuro, y la **asignación tipo → color** fijada en un mapa único. Antes de programar, el frontend enseña una maqueta (HTML o captura) del mapa con las capturas de referencia del usuario, y se aprueba.
3. **Vista de la frase en pantallas muy estrechas.** Si la frase con badges ocupa mucho, ¿se pliega a tres líneas con «Ver más»? **Recomendado: sí**, a partir de 4 líneas; la lista de debajo siempre completa.

## Plan sugerido por agente

1. **Orquestador**: verificar que T-0027a y T-0028 están en `dev`, y con el usuario resolver las 3 decisiones abiertas. Entrega: plan con maqueta de la pantalla (móvil y escritorio) y del mapa de colores.
2. **frontend**: `EntityBadge`, partir la frase, lista y control en línea, retirada de `EditDetails`, reutilización de los controles, bandeja, y «Parar dictado» que interpreta solo.
3. **qa**: tests de las funciones puras; guion de prueba manual por tipo de dato (editar y confirmar); regresión de las diez tarjetas y de los flujos de OT, fichaje y cita.
4. **docs-keeper**: docs, log, decisiones y changelog.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build
node scripts/docs/generate.mjs --check
```

Antes de pedir la aprobación final, levantar los stacks en local con Docker (borrando la ejecución anterior) y dar al usuario los comandos y este guion en el navegador a 375 px y en escritorio:

1. «Crea una cita el lunes a las 9 para un cambio de aceite en la 7958 BDD»: ver badges de día, hora, trabajo y matrícula; cambiar el día, la matrícula y el mecánico; confirmar y comprobar que la cita se crea con **los valores cambiados**.
2. «Añade tres horas de mano de obra y dos filtros de aceite» en una OT: editar minutos y cantidad; confirmar.
3. «Empieza fichaje en la 1234 BCD»: cambiar la OT; confirmar.
4. Con el dictado del navegador (Chrome y iPhone): hablar, pulsar «Parar dictado» y ver que **se interpreta solo**; repetirlo en silencio y comprobar que avisa.
5. Con otro rol (RECEPTIONIST), y con un borrador pendiente de aprobar visto por el ADMIN en la bandeja.
