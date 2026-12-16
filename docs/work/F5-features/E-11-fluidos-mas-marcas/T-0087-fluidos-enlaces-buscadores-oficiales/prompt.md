---
id: T-0087
titulo: Fluidos, botones a los buscadores oficiales con la matrícula
fase: F5-features
tipo: ui
feature: F-FLUIDS
prioridad: P2
estado: preparado
creado: 2026-12-16
epica: E-11
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0087-fluidos-enlaces-buscadores-oficiales
depende_de: []
---

# T-0087 · Fluidos, botones a los buscadores oficiales con la matrícula

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0087`.
¿Por qué esta configuración? Solo frontend y sin llamadas al servidor; modo plan para aprobar cómo se separan «traer datos» y «abrir web».

## Objetivo

En «Fluidos y capacidades», además de las fuentes que traen datos, un grupo de botones «Abrir en su web» para TotalEnergies, Elf, Gulf, Repsol y Petronas que abre su buscador oficial con la matrícula de la OT o del vehículo. Sustituye a la consulta de TotalEnergies desde el servidor, bloqueada por su WAF (D-472, D-477).

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-11-fluidos-mas-marcas/analisis.md` §«Enlaces».
- `apps/frontend/src/features/vehicleFluids/components/fluids-provider-buttons.tsx` (logos, grupos «Consultar en» y «Actualizar con», aviso «No hay proveedores configurados»).
- `apps/frontend/src/features/vehicleFluids/lib/providers.ts` (`ALL_PROVIDERS`, `configuredSources`, `providerPrivacyNote`).
- `apps/frontend/src/features/vehicleFluids/model/types.ts:137-165` (`FLUID_SOURCE_LABELS`, `FLUID_SOURCE_URLS`, `FLUID_PRODUCT_PAGE_URLS`).
- `apps/frontend/src/features/vehicleFluids/components/vehicle-fluids-card.tsx:44-60,140-155` (avisos con `FluidsSourceLinks` y botones) y `fluids-source-links.tsx` (patrón de enlace externo).
- `apps/frontend/src/features/settings/pages/settings-integraciones-page.tsx` (texto de qué datos salen a cada proveedor).
- `docs/architecture/design-system.md`.

## Requisitos / criterios de aceptación

- [ ] Constantes en el front (D-432), con la matrícula normalizada y codificada con `encodeURIComponent`:
  - TotalEnergies `https://lubconsult.totalenergies.com/TOTALSPAIN/plate/{m}?configuration=68`
  - Elf `https://lubconsult.totalenergies.com/ELFSPAIN/plate/{m}?configuration=356`
  - Gulf `https://lubconsult.totalenergies.com/GULFSPAIN/plate/{m}?configuration=355`
  - Repsol `https://lubricants.repsol.com/es/productos/buscador-por-matricula/?licensePlate={m}&country=ES&vehicleType=car`
  - Petronas `https://es.pli-petronas.com/es/lubricantes#/spain?searchMode=vrn&searchType=input&inputSearch={m}`
- [ ] Grupo «Abrir en su web», visualmente distinto de «Consultar en» (icono de enlace externo), con nombre accesible «Abrir {marca} en su web». Son enlaces reales, `target="_blank"` y `rel="noopener noreferrer"`; táctil de 44 px en móvil.
- [ ] Se ven cuando hoy se podría consultar (plan y taller activos y rol con permiso), con o sin perfiles guardados, y también si no hay ninguna fuente de datos configurada. Sin matrícula válida no se pintan. Nada se abre solo.
- [ ] TotalEnergies deja de ofrecerse como «Consultar en» aunque el backend la diga configurada; los perfiles TotalEnergies ya guardados se siguen viendo.
- [ ] Ningún enlace hace peticiones al backend ni gasta cupo.
- [ ] El texto de privacidad (tarjeta e Integraciones) dice que al pulsar un enlace la matrícula va en la dirección a la web de esa marca.
- [ ] Logos: si el usuario aporta los de Elf, Gulf, Repsol y Petronas, van en `features/vehicleFluids/assets/`; si no, botón con el nombre.
- [ ] Tests: URL exacta por marca con matrícula con espacios y guiones; atributos del enlace; visibilidad por permiso, plan y taller; TotalEnergies sin botón de consulta; perfil TotalEnergies guardado visible; OT con matrícula temporal; drawer y ficha.
- [ ] Docs: `node scripts/docs/generate.mjs --check` y fila F-FLUIDS en `docs/product/features.md`.
- [ ] Changelog: `- AAAA-MM-DD · T-0087 · F-FLUIDS · Nuevo: desde «Fluidos y capacidades» se abre el buscador oficial de TotalEnergies, Elf, Gulf, Repsol y Petronas con la matrícula ya puesta.`

## Fuera de alcance

- Cambios en el backend (el proveedor TotalEnergies se queda, apagado por entorno).
- Motul, Shell y Eni (T-0088 a T-0090).
- Incrustar las webs en un iframe.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Logos de las cuatro marcas nuevas: ¿los aporta?
- Petronas: la URL con matrícula la dio el usuario y no se ha probado desde aquí; confirmar en ventana privada que carga la lista.

## Plan sugerido por agente

1. **frontend**: constantes, grupo de enlaces, retirada del botón de TotalEnergies, textos.
2. **qa**: tests y prueba en móvil.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual: OT con 5502NCV, pulsar cada enlace y ver que carga el vehículo; repetir en iPhone.
```
