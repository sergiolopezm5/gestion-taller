# Novedades y cambios

Fuente de las notas de versión ("Novedades") para los clientes, la plataforma y la vista de actualizaciones.
- **Cuándo se escribe.** Al cerrar cada tarea, una línea en **Sin publicar**. Al publicar, `/release-check` propone convertir ese bloque en `## vX.Y.Z · fecha`.
- **Formato:** `- AAAA-MM-DD · T-NNNN · F-XXX · <texto para el usuario del taller>`.
  - En Novedades, Mejoras y Correcciones, el texto es el que leerá el taller: qué puede hacer ahora, no cómo está programado.
  - **Interno** no se muestra a los clientes: refactors, tests, docs y herramientas.
- Secciones (solo las que tengan entradas): **Novedades** (funciones nuevas) · **Mejoras** · **Correcciones** · **Seguridad** · **Interno**.

## Sin publicar

## v0.3.3 · 2026-12-04

### Correcciones
- 2026-12-04 · T-0011 · — · El taller ya no se queda sin pantalla si alguien abre una dirección mal formada.

### Interno
- 2026-12-04 · T-0011 · — · Test de regresión del servidor del front del taller (`pnpm test`, SEC-22).

## v0.3.2 · 2026-11-25

### Correcciones
- 2026-11-25 · T-0002 · F-PLATE · La búsqueda automática de matrícula vuelve a funcionar en producción: la clave del proveedor se configura en el entorno del servidor.

### Interno
- 2026-11-25 · T-0002 · F-PLATE · La clave de la API de matrículas sale del docker-compose y se lee del entorno (SEC-13).

## v0.3.1 · 2026-11-25

### Seguridad
- 2026-11-25 · T-0001 · F-AUTH · El registro público de talleres queda desactivado; las altas las hace el proveedor.

### Interno
- 2026-11-25 · T-0001 · F-SAAS · Scripts de alta de talleres y de features por tenant; se retira el endpoint /admin y se añaden tests de aislamiento entre tenants.
- 2026-11-24 · T-0000 · — · Sistema de desarrollo multiagente: documentación del proyecto, agentes, flujo de tareas y ramas, registro de decisiones y este changelog.

## v0.3.0 · 2026-11-17

### Novedades
- 2026-11-17 · — · F-MAINT · Borrado forzado de órdenes de trabajo y documentos, con aviso de lo que se va a borrar, y limpieza de datos.
- 2026-11-17 · — · F-APPT · Se pueden borrar las citas anuladas.

## v0.2.0 · 2026-11-17

### Novedades
- 2026-11-17 · — · F-PLAN · Planificación del taller por mecánico y elevador, con vista Hoy y organizador.
- 2026-11-17 · — · F-AGENDA · Agenda con citas y eventos internos.
- 2026-11-17 · — · F-TV · Modo TV para las pantallas del taller.

### Mejoras
- 2026-11-17 · — · F-WF · Rediseño del tablero de órdenes de trabajo y de su ciclo de vida.
