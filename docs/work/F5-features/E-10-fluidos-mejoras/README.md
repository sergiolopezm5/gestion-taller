---
id: E-10
titulo: Fluidos, mejoras de uso (secciones, proveedor elegido, alternativas e imágenes de botes)
fase: F5-features
features: [F-FLUIDS]
estado: en-curso
creado: 2026-12-15
---

# E-10 · Fluidos, mejoras de uso

## Objetivo

Tras probar la tarjeta de T-0073, hacerla más rápida y visual: «Fluidos y capacidades» como sección propia del sidebar de la OT y acceso rápido desde el panel principal; cada fluido colapsable con el producto recomendado y sus alternativas; el mecánico elige el proveedor (logos de Castrol, TotalEnergies e IADA) y puede consultar los que falten; IADA con selector de turismos o comerciales de menos de 7,5 t (furgonetas); y la imagen del bote de cada aceite de motor, guardada una sola vez para toda la instancia.

## Decisiones de partida

- Sidebar partido en dos secciones colapsables, «Vehículo» y «Fluidos y capacidades», en lugar de una subtarjeta (D-448).
- Acceso rápido desde la tarjeta de vehículo del panel principal: botón con icono de fluidos que abre un drawer propio (D-448).
- Sin buscador; cada tipo de fluido colapsable (solo el aceite de motor abierto); producto recomendado primero y alternativas en una lista colapsable (D-449).
- El mecánico elige el proveedor con sus logos y se ofrecen al final los no consultados o fallidos; ya no hay cascada automática en la pantalla (D-450).
- IADA con selector Turismos / Comerciales < 7,5 t (D-451).
- Imágenes de botes globales por instancia, clave fuente + id de producto, sin cruzar fuentes, solo aceites de motor al empezar (D-452).
- Los datos disponibles: Castrol da `recommendedProduct`, `alternateProducts` y `packartUrl` por producto; TotalEnergies da `uid`, `brandName` y `packshot`; IADA da el enlace a la página de cada producto (`https://www.iada.es/product/<slug>/`), y esa página lleva la foto del bote en `og:image` (comprobado el 2026-12-15 con `techplus-0w30-fully-synthetic`). Muestras de E-08 en `../E-08-fluidos-por-matricula/muestras/`.

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0081 · Fluidos: contrato de proveedores y productos | Productos con id, rol (recomendado o alternativa) e imagen de origen; proveedores configurados en `GET`; categoría de IADA | — | hecho |
| 2 | T-0082 · Fluidos: estructura de la UI y acceso rápido | Sección propia en el sidebar, sin buscador, tipos colapsables, recomendado y alternativas, drawer desde el panel principal | T-0073 | hecho |
| 3 | T-0083 · Fluidos: proveedores con logos y categoría de IADA | Selector Turismos / Comerciales < 7,5 t de IADA y, si procede, logos en el estado vacío (los botones de proveedor con logo se adelantaron en T-0082) | T-0081, T-0082 | preparado |
| 4 | T-0084 · Fluidos: imágenes de botes (backend) | Tabla global, descarga segura, endpoint autenticado | T-0081 | borrador |
| 5 | T-0085 · Fluidos: imágenes de botes en la UI | Miniatura con nombre debajo y ampliación | T-0082, T-0084 | borrador |
| 6 | T-0074 · Revisión de seguridad de E-08 y E-10 | Informe y correcciones (se amplía a esta épica) | T-0081 a T-0085 | preparado |

- T-0081 y T-0082 son independientes y se pueden hacer en paralelo (worktree por tarea, `docs/git-workflow.md`).
- `borrador` = depende del contrato real de otra tarea de la épica. Antes de lanzarla, se afina con `/nuevo-prompt T-NNNN`.

## Preguntas abiertas de la épica

- Derechos de las imágenes: son de los fabricantes (Castrol, TotalEnergies). Se usan como catálogo de producto para identificar el bote; el usuario decide si basta o si se pide permiso junto con el acceso oficial (D-413).
- Logos de Castrol, TotalEnergies e IADA en la UI: son marcas; se usan solo como identificación del proveedor consultado.
- Las imágenes de otros fluidos (refrigerante, caja…) quedan para más adelante.
