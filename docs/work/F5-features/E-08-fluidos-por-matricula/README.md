---
id: E-08
titulo: Fluidos y capacidades por matrícula (Castrol, TotalEnergies/ELF, IADA)
fase: F5-features
features: [F-FLUIDS, F-PLATE, F-VEH]
estado: preparado
creado: 2026-12-14
---

# E-08 · Fluidos y capacidades por matrícula

## Objetivo

Con la matrícula de la OT (vehículo dado de alta o temporal), el taller consulta desde la propia app qué aceite lleva el vehículo, cuánto cabe y qué refrigerante usa (y caja, frenos y dirección), sin salir a las webs de Castrol, TotalEnergies/ELF e IADA. El resultado se guarda por matrícula en el taller y se ve en la OT y en la ficha del vehículo sin volver a consultar.

El análisis completo (cómo funciona cada web, endpoints, riesgos, diseño) está en [`analisis.md`](analisis.md) y las respuestas reales capturadas el 2026-12-14, en [`muestras/`](muestras/) (sin tokens; sirven de fixtures de los tests).

## Decisiones de partida

- Se usan los endpoints internos, sin contrato, de las tres webs. La integración es **opcional**, apagada por plan y tolerante a fallos; la OT nunca depende de ella (D-413).
- **Bajo demanda**, con botón. Como mucho 2 consultas por vehículo: Castrol **o** TotalEnergies según el vehículo, más IADA. El resultado queda guardado y no se vuelve a consultar salvo con «Actualizar» (D-414).
- Castrol: matrícula → variantes con `usaLicensePlateSearch` (también en España) → `recommendations`. TotalEnergies: `vrm` → `equipment`. IADA no busca por matrícula: se cruza con los datos de la fuente anterior y, si no cuadra, el mecánico elige en sus selectores (D-415).
- Los datos se guardan por matrícula normalizada dentro del tenant, así valen para vehículos temporales y dados de alta (D-416).

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0071 · Fluidos por matrícula: backend con Castrol y TotalEnergies | Módulo `vehicle-fluids`, `VehicleFluidProfile`, interruptores de plan y taller, endpoints lookup/select/get, límite de consultas | — | preparado |
| 2 | T-0072 · Fluidos: proveedor IADA y cruce con Castrol | Cascada de selectores, parser del HTML, cruce automático y selectores manuales | T-0071 | preparado |
| 3 | T-0073 · Fluidos: tarjeta en la OT y en la ficha del vehículo | Tarjeta «Fluidos y capacidades» con todos sus estados, diálogo de variantes, selectores de IADA, interruptor en Integraciones | T-0071, T-0072 | borrador |
| 4 | T-0074 · Fluidos: revisión de seguridad de la épica | Informe de `security` y correcciones | T-0073 | preparado (tras T-0073) |

- `borrador` = depende de los endpoints reales de T-0071 y T-0072 (T-0073). Antes de lanzarla, se afina con `/nuevo-prompt T-NNNN`.
- Una conversación por tarea.

## Preguntas abiertas de la épica

- Acceso oficial: pedir al distribuidor o a Olyslager una vía con contrato. Si llega, solo cambian los proveedores, no el resto.
- ¿Qué hacer si Castrol activa el captcha en España? De momento, degradar a «fuente no disponible» con enlace al buscador y usar TotalEnergies como respaldo.
- Vehículos eléctricos y motos: Castrol y TotalEnergies los tratan en otras categorías (`categories`); la primera versión solo cubre turismos y furgonetas ligeras.
