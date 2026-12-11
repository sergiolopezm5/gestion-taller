---
id: T-0055
titulo: Vista «Trabajo» de la OT (plana con un servicio, agrupada con General) y totales
fase: F2-ui
tipo: ui
feature: F-SRV
prioridad: P1
estado: preparado
creado: 2026-12-10
epica: E-06
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0055-vista-trabajo-ot
depende_de: [T-0054, T-0052]
---

# T-0055 · Vista «Trabajo» de la OT y totales

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0055`.
¿Por qué esta configuración? Es el rediseño principal del trabajo de la OT e incluye partir `service-card.tsx`, que tiene 1800 líneas.

## Objetivo

Hoy gestionar M.O. y material exige crear servicios, separarlos y fichar por servicio, aunque casi todas las OT tienen uno solo. La pestaña «Trabajo» lo simplifica (D-312 y D-318):

- **Con un servicio**: vista plana, sin tarjeta de servicio.
- **Con varios**: tarjetas compactas más «General de la OT».
- **Siempre**: las líneas incompletas se marcan en amarillo, la M.O. no lleva nombre obligatorio, hay menos espacio en blanco y una barra de totales de la OT.

## Contexto mínimo (leer solo esto)

- Backend de T-0054:
  - `isDefault` en los servicios.
  - `serviceId = null` solo es válido con 2 o más servicios.
  - Borrar un servicio con `moveLinesTo`.
  - Fichaje sin `workOrderServiceId`.
  - M.O. sin nombre.
- `apps/frontend/src/features/workOrderServices/components/service-card.tsx`:
  - Cabecera: `:1268-1419`.
  - Nota: `:1445-1463`.
  - M.O.: `:1465-1554`. `addLaborDraft` está en `:691-705` y copia `service.name` en `:697`.
  - Fichajes: `:1556`.
  - Material: `:1567-1662`.
  - Inspecciones: `:1664-1789`.
  - Colores de paleta y `<select>` nativo.
- `services-tab.tsx`: «Nuevo servicio» con el nombre literal en `:130`, buscador, drag y plantillas.
- `reorderable-editable-table.tsx`.
- `labors-tab.tsx`, `workOrderParts/components/materials-tab.tsx`, `work-order-labors-table.tsx` y `work-order-parts-table.tsx`: estas pestañas se eliminan.
- `labor-editor-dialog.tsx`: ya rediseñado en T-0054 (ver «M.O.: ya hecho en T-0054»).
- `part-editor-dialog.tsx`: sin selector de servicio.
- `timeEntries/components/start-timer-modal.tsx:52,88-94,170-175` y `service-time-entries-section.tsx`.
- `features/workOrders/components/work-order-pricing-summary.tsx`: existe pero no se usa en ninguna pantalla.
- `features/workOrders/lib/work-order-pricing.ts`.
- `work-order-detail-page.tsx`: pestañas y rutas de contenido.
- D-004: el término es «Fichaje».
- Capturas del usuario de la conversación de planificación de E-06:
  - M.O. llamadas «Servicio».
  - Tablas con cabeceras vacías.
  - En móvil, el lápiz que era el estado.

## Requisitos / criterios de aceptación

**Pestañas**
- [ ] «Servicios» pasa a llamarse «Trabajo».
- [ ] Se quitan las pestañas M.O. y Materiales, y sus componentes si ya no se usan.

**Con un solo servicio (vista plana)**
- [ ] Título opcional en gris («Título del trabajo (opcional)»), editable en línea.
- [ ] Sin estado de servicio.
- [ ] Listas compactas de M.O. y material.
- [ ] Bloque de fichaje con texto: «Iniciar fichaje», sin tener que elegir servicio.
- [ ] Nota.
- [ ] Inspecciones, plegadas si no hay ninguna.
- [ ] Enlace secundario «+ Añadir otro servicio».

**Con 2 o más servicios**
- [ ] Tarjetas compactas, con el principal primero. Si no tiene nombre, muestra «Servicio principal» en gris, como invitación a nombrarlo.
- [ ] Al final, la sección «General de la OT» con su M.O. y su material. No tiene fichaje.
- [ ] El menú ⋮ de cada línea tiene «Mover a…» (otro servicio o General).
- [ ] Al iniciar un fichaje se elige el servicio, con el principal preseleccionado.
- [ ] El estado de cada servicio es el mismo selector propio (primitiva, sin `<select>` nativo) en móvil y escritorio: icono y texto en escritorio, solo icono en móvil. Desaparece en móvil el botón con lápiz. (Pedido del usuario al revisar T-0054; sustituye al «badge con texto».)
- [ ] El ⋮ del servicio tiene «Guardar plantilla», «Editar» y «Eliminar…». «Eliminar…» pregunta a dónde mover las líneas: al principal o a General. El principal no se puede eliminar.

**Líneas incompletas**
- [ ] Se marcan con fondo e icono `warning` y el texto «Falta precio / tiempo / cantidad / impuesto».
- [ ] M.O. incompleta: sin tiempo o sin tarifa.
- [ ] Material incompleto: sin cantidad o sin precio.
- [ ] Impuesto: si `defaultTaxPercent` es nulo.

**M.O.: ya hecho en T-0054 (mantenerlo al partir `service-card.tsx`)**
- La M.O. nace con el nombre «Mano de obra» (editable; el backend lo guarda si llega sin nombre). `addLaborDraft` ya no copia `service.name`.
- Tiempo obligatorio: la línea nueva de escritorio es borrador (aviso «Falta el tiempo») hasta tener horas o minutos; una línea guardada no se puede dejar sin tiempo; el diálogo no deja guardar sin tiempo.
- Diálogo de M.O. rediseñado: nombre → tiempo → tarifa y descuento → servicio (solo con 2 o más: servicios, el principal sin nombre como «Servicio principal», y «General de la OT») → «Más opciones» plegado (descripción, estado, técnico, tags). «Eliminar» con confirmación en el pie (`secondaryAction` de `FormModal`), también en móvil.

**Densidad y estilo**
- [ ] Sin cabeceras de tabla cuando no hay filas.
- [ ] Un único estilo para «+ Añadir».
- [ ] Menos padding.
- [ ] Mayúsculas coherentes: «Añadir nota», «Añadir material».

**Totales**
- [ ] Barra fija al pie de la zona de contenido con neto, IVA y total de la OT. En móvil va encima de la barra inferior y no tapa contenido (T-0049).
- [ ] Usa `WorkOrderPricingSummary` y `work-order-pricing.ts`.

**Refactor**
- [ ] `service-card.tsx` se parte en cabecera, sección de M.O., sección de material, fichaje e inspecciones. La vista plana, las tarjetas y General reutilizan las secciones. Ningún fichero queda por encima de 600 líneas.
- [ ] Solo tokens y primitivas (`Select` en lugar de `<select>`).
- [ ] La OT facturada sigue en solo lectura (T-0051).

**Tests (Vitest)**
- [ ] Vista plana frente a agrupada.
- [ ] General solo con 2 o más servicios.
- [ ] «Mover a…».
- [ ] Eliminar con destino.
- [ ] Líneas incompletas.
- [ ] Placeholder de la M.O.
- [ ] Totales iguales a la suma de las líneas.

**Docs y changelog**
- [ ] Docs:
  - `glossary.md`: Trabajo, servicio principal, General de la OT.
  - `features.md`: F-SRV y F-PARTS.
  - `design-system.md`: deuda de `service-card.tsx` y colores.
- [ ] Changelog: «Nueva pestaña "Trabajo" en la OT: con un solo servicio, la mano de obra, el material y el fichaje se apuntan directamente, sin tarjetas de servicio. Con varios servicios, además hay líneas generales de la OT y se pueden mover entre servicios. Las líneas sin precio, tiempo o cantidad se marcan en amarillo y la OT muestra su total.»

## Fuera de alcance

- La factura y el PDF.
- Renombrar «Ticajes» en el menú inferior y en el resto de la app (pregunta abierta de E-06).
- La vista de tablet.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Confirmar el nombre «General de la OT» para las líneas sin servicio.
- ¿Se aplica aquí D-004 en toda la app (menú «Ticajes» → «Fichajes»), o en una tarea aparte?

## Plan sugerido por agente

1. **frontend**:
   - partir `service-card.tsx`;
   - vista plana, vista agrupada y General;
   - líneas incompletas;
   - diálogos;
   - totales;
   - quitar las pestañas.
2. **qa**: tests y recorrido manual en móvil y escritorio.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
wc -l src/features/workOrderServices/components/*.tsx | sort -n | tail -5
```

Recorrido manual en Docker local:
1. OT nueva: vista plana; apuntar M.O. sin nombre, material y fichaje sin elegir servicio.
2. Añadir un segundo servicio: aparece «General de la OT».
3. Mover una línea.
4. Eliminar el segundo servicio llevando sus líneas al principal: se vuelve a la vista plana.
5. Una línea sin precio sale en amarillo.
6. Los totales cuadran.
