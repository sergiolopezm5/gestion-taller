---
id: E-11
titulo: Fluidos, más marcas (enlaces a buscadores oficiales y proveedores Motul, Shell y Eni)
fase: F5-features
features: [F-FLUIDS]
estado: hecho
creado: 2026-12-16
---

# E-11 · Fluidos, más marcas

## Objetivo

Que el mecánico llegue desde la OT a más marcas de lubricante: con un botón que abre la web oficial con la matrícula puesta (TotalEnergies, Elf, Gulf, Repsol, Petronas) y trayendo los datos e imágenes dentro de la app de Motul, Shell y Eni, como ya se hace con Castrol.

El análisis de cada web, con endpoints, bloqueos y riesgos, está en [`analisis.md`](analisis.md); las respuestas reales, en [`muestras/`](muestras/).

## Decisiones de partida

- Motul y Shell entran como proveedores de datos; el usuario afirma tener permiso (D-475, D-476).
- El usuario afirma tener licencia de todas. Se traen datos solo de las que no estén bloqueadas por antibot; las demás van como enlace. No se sortean captchas ni WAF (D-477).
- Las URL de buscadores oficiales son constantes del front (D-432); las URL que usa el backend, por entorno (regla 10).

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0087 · Fluidos: botones a buscadores oficiales | TotalEnergies, Elf, Gulf, Repsol y Petronas con la matrícula en la URL | — | hecho |
| 2 | T-0088 · Fluidos: proveedor Motul | Consulta, datos, imágenes y botón; alta de fuentes ordenada | T-0087 | hecho |
| 3 | T-0089 · Fluidos: proveedor Shell | Igual, para Shell, con prefijo de ruta en las imágenes | T-0088 | hecho |
| 4 | T-0090 · Fluidos: proveedor Eni | Ficha de Eni a partir del vehículo de Castrol o Motul (o buscando en Castrol) | T-0088 | hecho |

- `borrador` = por preparar. Antes de lanzarla, `/nuevo-prompt T-NNNN`.
- T-0089 y T-0090 hechas (Eni: D-495 a D-504). El alta de una fuente quedó en `apps/backend/src/vehicle-fluids/lib/fluid-sources.ts` + clase en `FLUIDS_PROVIDER_CLASSES` + valor del enum Prisma, y en el front `features/vehicleFluids/model/sources.ts` + tipo + logo. Eni reutiliza el vehículo de ENI, CASTROL o MOTUL y, sin él, busca en Castrol.

## Preguntas abiertas de la épica

- Eni: la clave es la de la web de Olyslager (D-496), compartida por todos los talleres y revocable (SEC-63). Pedir clave propia y contrato; si Eni la cambia, deja de dar datos sin tocar código.
- Permiso por escrito: Motul confirmado por el usuario, cubre guardar datos, copiar imágenes, SaaS y datos de Olyslager (D-481); falta conservarlo por escrito. Shell (OATS): confirmado por el usuario (D-491). Eni (Olyslager): permiso confirmado por el usuario (D-497); falta conservarlo por escrito.
- Fuentes ya integradas: los términos de Olyslager prohíben a sus suscriptores copiar o almacenar; Castrol e IADA usan datos suyos. Una licencia de Olyslager daría una vía con contrato (D-413).
- Claves de API o admisión de la IP del servidor: pedirlas a TotalEnergies, Repsol y Petronas. Si llegan, pasan de enlace a proveedor.
- Límite diario de matrículas de Motul (cifra desconocida); en SaaS lo comparten los talleres. Mitigado en T-0088: enfriamiento de 6 h tras 403/429 y 20 búsquedas por matrícula y taller al día (D-485); el límite por IP sigue compartido (SEC-62 (8)).
- Logos: Motul, Shell y Eni ya en `features/vehicleFluids/assets/` (T-0088 a T-0090). Shell recortado en T-0089 (180x52).
- Petronas: sigue enlazando la precarga (D-479); no se enlaza el resultado directo con el id OATS (D-489).
