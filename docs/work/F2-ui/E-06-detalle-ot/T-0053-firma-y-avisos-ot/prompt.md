---
id: T-0053
titulo: Firma plegable y avisos en amarillo de información que falta en la OT
fase: F2-ui
tipo: ui
feature: F-SIGN
prioridad: P2
estado: preparado
creado: 2026-12-10
epica: E-06
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0053-firma-y-avisos-ot
depende_de: [T-0052]
---

# T-0053 · Firma plegable y avisos de información que falta

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0053`.
¿Por qué esta configuración? Es una tarea de UI de una sola capa y el diseño ya está decidido.

## Objetivo

- **Firma pendiente.** Hoy ocupa unos 600 px. Pasa a una tarjeta plegada con icono amarillo de alerta, título, descripción y flecha; al pulsar se despliega el formulario completo. Funciona igual en móvil y en escritorio, y se puede recoger en cualquier momento.
- **Datos que faltan.** Las tarjetas de la ficha de la OT avisan en amarillo cuando falta un dato necesario (D-317).
- **Panel derecho.** Sus tarjetas se pueden plegar, con flecha arriba/abajo.

## Contexto mínimo (leer solo esto)

- `apps/frontend/src/features/workOrders/components/work-order-consent-section.tsx`: la firma.
- `work-order-info-panel.tsx`:
  - `SectionCard`, en `:84-107`.
  - Bloque de consentimiento, en `:31-82`.
  - Usa colores de paleta: `amber-*` y `emerald-*`.
- `work-order-summary-cards.tsx`: tarjetas de la vista ampliada, con `bg-blue-50` y `emerald-*`.
- La línea resumen compacta de T-0052 está en `work-order-detail-header.tsx`.
- Token de aviso: `--warning` en `index.css:34-35`; `StatusBadge` con tono `warning` en `shared/ui/status-badge.tsx`.
- No hay primitiva Collapsible ni Accordion (`package.json`).
- Datos del vehículo temporal: `vehiclePlateText`, `vehicleBrandText` y `vehicleModelText` (T-0029).

## Requisitos / criterios de aceptación

- [ ] Helper `features/workOrders/lib/work-order-missing-info.ts`. `getWorkOrderMissingInfo(order)` devuelve, por bloque, la lista de lo que falta:
  - cliente: sin asignar, sin teléfono;
  - vehículo: temporal o sin asignar, sin marca, sin modelo, sin VIN;
  - datos: km vacíos;
  - consentimiento: sin firma.
- [ ] Componente `shared/ui/collapsible-section.tsx`: cabecera-botón con icono, título, aviso opcional y chevron arriba/abajo, `aria-expanded`/`aria-controls` y contenido plegable. Solo tokens.
- [ ] Firma:
  - Plegada por defecto: icono `text-warning`, «Consentimiento pendiente», descripción y chevron.
  - Toda la tarjeta o el chevron la despliegan, con firmante, lienzo, «Limpiar» y «Guardar firma».
  - Se ve bajo la cabecera mientras esté pendiente. En una OT facturada no aparece (T-0051).
- [ ] Panel derecho:
  - Cada sección (Orden, Cliente, Vehículo, Datos, Notas y Consentimiento) pasa a `CollapsibleSection`.
  - El icono de la sección se pinta `text-warning` cuando su bloque tiene algo pendiente, con un `title` o texto accesible que dice qué falta.
- [ ] Las tarjetas de resumen (vista ampliada) y la línea compacta de T-0052 usan el mismo helper y el mismo icono de aviso.
- [ ] Los `amber-*`, `emerald-*`, `blue-*` y `bg-white` de estos componentes pasan a tokens (`warning`, `success`, `primary`, `card`).
- [ ] Tests (Vitest): el helper con todos los casos, incluido el vehículo temporal sin marca, y el render plegado/desplegado de la firma y de `CollapsibleSection`.
- [ ] Docs: `CollapsibleSection` en la tabla de patrones de `design-system.md`; la deuda de colores, actualizada.
- [ ] Changelog: «La firma pendiente ocupa una sola línea y se despliega al pulsarla. Las fichas de la OT avisan en amarillo de los datos que faltan (cliente, teléfono, vehículo, marca, modelo, VIN, km y firma) y se pueden plegar.»

## Fuera de alcance

- Que el backend exija estos datos: solo es un aviso visual.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ¿Las secciones del panel arrancan abiertas, o solo las que tienen avisos? Propuesta: todas abiertas, con el estado guardado por dispositivo.

## Plan sugerido por agente

1. **frontend**: helper, `CollapsibleSection`, firma, panel y tarjetas.
2. **qa**: tests y recorrido manual.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test
```

Prueba manual en Docker local con la OT RO26-000003 (sin cliente, vehículo temporal, sin km y sin firma):
- Avisos en cliente, vehículo, datos y firma.
- La firma se despliega y se guarda.
- Tras guardar la firma, su aviso desaparece.
