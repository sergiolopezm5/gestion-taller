---
id: T-0078
titulo: Citas — ocultar «Añadir descripción» del servicio y placeholder de fecha y hora en iPhone
fase: F4-lanzamiento
tipo: ui
feature: F-APPT
prioridad: P3
estado: preparado
creado: 2026-12-14
epica: —
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [frontend, qa]
rama: fix/T-0078-cita-sin-descripcion-y-fecha-ios
depende_de: []
---

# T-0078 · Citas: ocultar «Añadir descripción» del servicio y placeholder de fecha y hora en iPhone

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo (rama desde `dev`) y escribe `/ejecutar T-0078`.
¿Por qué esta configuración? Dos ajustes de interfaz, solo frontend, con la ubicación conocida.

## Objetivo

**A.** En «Nueva cita» y «Editar cita», en «Servicios a realizar», se oculta **por ahora** el botón «Añadir descripción» de cada servicio. Las descripciones que ya existan **se siguen viendo y editando** (D-428).

**B.** En el iPhone (Safari y PWA), los campos de fecha y hora vacíos de «¿Cuándo?» salen **en blanco**, sin pista de qué va ahí, y confunden. En Firefox móvil salen «dd/mm/aaaa» y «--:--». Esperado: en iOS, un placeholder equivalente mientras estén vacíos. El usuario aportó capturas de las dos vistas: la PWA de iPhone en blanco y Firefox con placeholder.

## Causa

- **A:** el botón está en el editor común `apps/frontend/src/features/workOrderServices/components/planned-services-editor.tsx:237-262` (`showDescription`, `:148`). Ese editor también lo usa «Nueva OT» (`create-work-order-form.tsx:283`), así que hay que ocultarlo solo en citas (`appointment-form.tsx:317`).
- **B:** Safari en iOS no pinta placeholder en `<input type="date|time">` vacío e ignora el atributo `placeholder`. Los campos están en `apps/frontend/src/features/planning/components/visits-editor.tsx:286` (`type="date"`) y `:296` (`TimeInput`, `apps/frontend/src/shared/ui/time-input.tsx`). Ya hay CSS para estos campos en iOS en `apps/frontend/src/index.css:112` (`.appointment-datetime-input::-webkit-date-and-time-value`).

## Contexto mínimo (leer solo esto)

- `docs/architecture/design-system.md` (tokens y primitivas; regla 4 de CLAUDE.md).
- Los ficheros de arriba, más otros campos de fecha y hora de la app: `grep -rln 'type="date"\|type="time"\|type="datetime-local"' apps/frontend/src` (unos 15 ficheros: recepción, fichajes, compras, facturas…).

## Requisitos / criterios de aceptación

### A

- [ ] Nueva prop en `PlannedServicesEditor`, por ejemplo `allowAddDescription` (por defecto `true`). `appointment-form` pasa `false`: no aparece «Añadir descripción».
- [ ] Si un servicio de la cita ya tiene descripción (de una plantilla, del asistente o de una cita antigua), se sigue viendo y editando, y se guarda como hasta ahora.
- [ ] «Nueva OT» no cambia.

### B

- [ ] Un `DateInput` común en `shared/ui` y `TimeInput` muestran, **solo mientras están vacíos y solo donde el navegador no pinta su propio placeholder (iOS/WebKit móvil)**, un texto superpuesto con color de placeholder (`text-muted-foreground`): «dd/mm/aaaa» y «--:--». El texto no capta toques (`pointer-events-none`), así que tocar el campo abre el selector nativo.
  - Detección por CSS, por ejemplo `@supports (-webkit-touch-callout: none)`, o un hook de plataforma. Elegir lo más simple y anotarlo en el log.
  - En Firefox, Chrome y escritorio no se duplica el placeholder nativo.
- [ ] `visits-editor` usa `DateInput`. Se pasan a `DateInput` y `TimeInput` los demás campos de fecha y hora de la app donde el cambio sea directo (mismo valor `yyyy-mm-dd` o `HH:mm`). `datetime-local` queda fuera, salvo que sea trivial con el mismo patrón; anotar en el log los que queden.
- [ ] Sin colores de paleta ni `text-[Npx]` (regla 4).

### Común

- [ ] Tests (regla 8):
  - `appointment-form` sin «Añadir descripción», y con un servicio con descripción → el textarea se ve;
  - `create-work-order-form` sigue con el botón;
  - `DateInput` y `TimeInput`: con valor vacío y el modo iOS simulado se pinta el placeholder; con valor, no.
- [ ] Docs: `docs/architecture/design-system.md` (`DateInput` y `TimeInput` como primitivas para fecha y hora).
- [ ] Changelog (Mejoras): «Citas: los servicios ya no muestran "Añadir descripción". En iPhone, los campos de fecha y hora vacíos indican el formato.»

## Fuera de alcance

- Cambiar a un selector de fecha propio (no nativo).
- Quitar la descripción del modelo o del backend.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna (D-428: las descripciones existentes se siguen viendo)

## Plan sugerido por agente

1. **frontend**: prop en `PlannedServicesEditor`; `DateInput` y el placeholder de `TimeInput`; usarlos en `visits-editor` y en el resto de campos directos.
2. **qa**: tests y suites de `appointments`, `planning`, `workOrderServices` y `shared/ui`.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test -- appointments planning workOrderServices shared/ui
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local: Nueva cita → servicios sin «Añadir descripción»; Nueva OT → sí lo tiene
# iPhone (Safari o PWA) o simulador iOS: Nueva cita → ¿Cuándo? → fecha y hora vacías muestran «dd/mm/aaaa» y «--:--»; al elegir, desaparece; Firefox móvil sin duplicados
```
