---
id: E-06
titulo: Detalle de OT usable en móvil y escritorio (shell fijo, modales seguros, cabecera compacta y trabajo simplificado)
fase: F2-ui
features: [F-WO, F-SRV, F-PARTS, F-TIME, F-INSP, F-SIGN]
estado: preparado
creado: 2026-12-10
---

# E-06 · Detalle de OT usable en móvil y escritorio

## Objetivo

Hoy la vista de detalle de la OT (`/work-orders/:id`) tiene varios problemas:
- No tiene jerarquía: los datos salen dos o tres veces y el trabajo real (M.O., material, fichajes) queda muy abajo, sobre todo en móvil.
- Tiene fallos que se ven en producción:
  - la cabecera de escritorio se pliega sola y mal;
  - en móvil el topbar desaparece y deja un hueco blanco;
  - la barra inferior tapa el final del contenido;
  - los drawers suben con el teclado;
  - los modales se cierran sin querer y se pierden datos;
  - una OT facturada sigue siendo editable.
- El modelo de servicios obliga a gestionar varios servicios, cuando casi todas las reparaciones tienen uno.

Al terminar la épica:
- El shell móvil es estable en toda la app.
- Drawers y diálogos solo se cierran a propósito.
- La OT facturada queda bloqueada.
- La cabecera de la OT es compacta.
- El trabajo se apunta en una vista plana, con servicios extra solo cuando hacen falta.

Esta es la primera iteración: el usuario añadirá más puntos. La vista de tablet queda pendiente de capturas.

## Decisiones de partida

- Shell móvil: el topbar y la barra inferior van fijos y solo hace scroll el contenido, en toda la app (D-316).
- Drawers y diálogos, en toda la app, solo se cierran con la X o con los botones inferiores. No se cierran deslizando ni pulsando fuera. Escape equivale a la X. Si hay cambios, sale «¿Descartar cambios?» (D-310).
- El icono de «más acciones» es ⋮ (vertical) en toda la app (D-314).
- La OT facturada queda totalmente bloqueada. Al facturar se avisa de los fichajes en marcha y se cierran solos (D-311).
- Cabecera compacta, igual en móvil y escritorio:
  - Facturar y Asistente van al ⋮.
  - Con «+ información», la línea resumen se sustituye por las tarjetas actuales.
  - El panel derecho de escritorio se mantiene.
  - «Registrar entrada» y «Entregar vehículo» salen de la cabecera; siguen en el tablero.
  - La flecha atrás va al topbar.
  - Se quita el plegado automático.
  - (D-315)
- Avisos en amarillo cuando falta: cliente, teléfono, vehículo (temporal o sin asignar), marca, modelo, VIN, km o firma. La firma se puede recoger en cualquier momento, desde una tarjeta plegable (D-317).
- Servicio principal por defecto:
  - Con un servicio, vista plana y todo va a él.
  - Con dos o más, aparece «General de la OT» para las líneas sin servicio.
  - El principal no se borra; al borrar otro servicio se elige a dónde van sus líneas.
  - Un fichaje siempre va a un servicio.
  - (D-312)
- La futura factura o PDF mostrará una lista única de M.O. y material, sin desglose por servicio (D-313).
- La M.O. no necesita nombre. Las líneas incompletas se marcan en amarillo. La pestaña «Servicios» pasa a «Trabajo», se quitan las pestañas M.O. y Materiales y se añade una barra de totales (D-318).
- Término «Fichaje», no «Ticaje»: lo fija D-004 (2026-11-24).

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0049 · Shell móvil fijo y teclado en drawers | Topbar y barra inferior siempre visibles; solo hace scroll el contenido; el final no queda tapado; drawers pegados al teclado | — | preparado |
| 2 | T-0050 · Drawers y diálogos con cierre explícito, «Descartar cambios» e icono ⋮ | Sin cierre al deslizar ni al pulsar fuera; alerta si hay cambios; ⋮ vertical en toda la app | T-0049 | preparado |
| 3 | T-0051 · OT facturada totalmente bloqueada | Sin ningún control editable en front; 409 en back (inspecciones incluidas); al facturar se cierran los fichajes en marcha | — | preparado |
| 4 | T-0052 · Cabecera compacta de la OT | Cabecera compacta y ampliada, sin plegado automático, pestañas fijas arriba, flecha atrás en el topbar | T-0049, T-0050 | preparado |
| 5 | T-0053 · Firma plegable y avisos de información que falta | Tarjeta de firma plegable; tarjetas del panel plegables con aviso amarillo | T-0052 | preparado |
| 6 | T-0054 · Servicio principal y líneas «General de la OT» (backend) | `isDefault`, reglas con 1 frente a varios servicios, borrar con destino, fichaje sin servicio, M.O. sin nombre, backfill | T-0051 | preparado |
| 7 | T-0055 · Vista «Trabajo» y totales de la OT | Vista plana, agrupada con General, «Mover a…», líneas incompletas en amarillo, barra de totales, `service-card.tsx` partido | T-0054, T-0052 | preparado |

- Cada tarea tiene su carpeta aquí dentro (`T-NNNN-slug/`) y se lanza sola, en su propia conversación.
- T-0054 (backend) puede ir en paralelo a T-0052 y T-0053, en un worktree aparte.
- `security` revisa al final de T-0051 y T-0054: tocan datos facturados y un backfill por tenant.

## Fuera de la épica

- La vista de tablet (768–1279 px): cuando haya capturas.
- La factura y el PDF de OT (roadmap, backlog). D-313 solo fija cómo mostrarán las líneas.
- Renombrar «Ticajes» → «Fichajes» en el menú y el resto de la app (D-004 sin aplicar): queda como pregunta abierta.

## Preguntas abiertas de la épica

- ¿Aplicar D-004 en toda la app (menú inferior «Ticajes» → «Fichajes») dentro de T-0055 o en una tarea aparte?
- Nombre del grupo sin servicio: «General de la OT» es una propuesta; confirmar con el usuario al lanzar T-0055.
