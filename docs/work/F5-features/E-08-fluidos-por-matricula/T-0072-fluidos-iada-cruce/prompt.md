---
id: T-0072
titulo: Fluidos, proveedor IADA y cruce con Castrol
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: preparado
creado: 2026-12-14
epica: E-08
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa]
rama: feat/T-0072-fluidos-iada-cruce
depende_de: [T-0071]
---

# T-0072 · Fluidos, proveedor IADA y cruce con Castrol

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0072`.
¿Por qué esta configuración? Hay que parsear HTML de un tercero sin ejecutarlo y decidir un cruce aproximado; delicado, aunque de una sola capa.

## Objetivo

Completar `vehicle-fluids` con IADA: tras elegir variante en Castrol o TotalEnergies, intentar localizar el mismo vehículo en los selectores de IADA (marca → modelo → tipo) y guardar su recomendación (capacidades, filtro, refrigerante, productos). Si el cruce no es único, devolver los candidatos para que el mecánico elija, y ofrecer los selectores manuales.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-08-fluidos-por-matricula/analisis.md`, sección IADA y «Flujo».
- `docs/work/F5-features/E-08-fluidos-por-matricula/muestras/iada-*`: marcas, modelos de Audi y una recomendación real.
- Lo creado en T-0071: `apps/backend/src/vehicle-fluids/` (interfaz de proveedor, `FluidProfile`, `VehicleFluidProfile`, límite de consultas, `common/http`). Leer su `log.md`.
- Protocolo de IADA: `POST FLUIDS_IADA_URL` (form-urlencoded, `lang=es`): `order=get_categories`; `action=GetMakeList|GetModelList|GetTypeList` con `endpoint` y `params[CategoryID|MakeID|ModelID]`; `action=TypeID2Recommendation&params[Type]=…`. Responde fragmentos HTML. Cabecera `Referer` de su buscador.
- Nombres: Castrol «Audi (EU)» / «A5, S5, RS 5» / «A5 50 TDI quattro (210 kW)» ↔ IADA «Audi (EU)» / «A5, S5, RS 5, F5 (2016-2025)» / «A5 50 TDI quattro (210 kW) (2020-2025)».

## Requisitos / criterios de aceptación

- [ ] `IadaFluidsProvider` con `FLUIDS_IADA_URL` y `FLUIDS_IADA_REFERER` por entorno (vacía = desactivado; declaradas en los compose y `.env*.example`).
- [ ] Parser del HTML con `node-html-parser` (añadir la dependencia), extrayendo **solo texto**: nunca se guarda ni se reenvía HTML. Componentes: motor (capacidad, **capacidad del filtro**, uso), caja, frenos, servodirección, refrigeración (capacidad y producto, p. ej. «AR GLYCOGEL ORGANICO 50%»), con rango de temperatura de cada producto. Mapeados a `FluidProfile` de T-0071.
- [ ] Cruce automático desde Castrol: marca exacta (ignorando mayúsculas), modelo de Castrol contenido como prefijo del modelo de IADA, tipo exacto sin el sufijo de años, y años solapados. Solo se acepta si queda **un único** candidato; si no, se devuelven los candidatos.
- [ ] Desde TotalEnergies (nombres distintos) no se cruza solo: se devuelven marca, modelo y los candidatos que se puedan preseleccionar por marca y serie, y el resto se elige a mano.
- [ ] Endpoints (mismos guards, roles e interruptores que T-0071): `GET /vehicle-fluids/iada/makes`, `/iada/models?makeId=`, `/iada/types?modelId=` y `POST /vehicle-fluids/iada/select { plate, typeId }` (guarda el perfil `IADA`, con `typeId` verificado contra una cascada reciente de ese tenant). `POST /vehicle-fluids/select` de T-0071 pasa a incluir el resultado del cruce (`iada: { status: 'MATCHED' | 'AMBIGUOUS' | 'NONE' | 'UNAVAILABLE', candidates? }`).
- [ ] Caché corta en memoria de marcas, modelos y tipos de IADA (cambian muy poco) para no repetir la cascada; cuenta dentro del límite de consultas por tenant.
- [ ] Fallo de IADA (red, HTML distinto, vacío) → `UNAVAILABLE`, sin afectar al perfil de Castrol o TotalEnergies ya guardado.
- [ ] Tests con las muestras: parser (motor con filtro, refrigerante), cruce con candidato único, ambiguo y ninguno, HTML inesperado, y aislamiento entre tenants. Una prueba de que ningún campo guardado contiene etiquetas HTML.
- [ ] Docs: `node scripts/docs/generate.mjs`; `architecture/deployment-models.md` (variables).
- [ ] Changelog: `- 2026-12-14 · T-0072 · F-FLUIDS · Interno: se añade IADA a la consulta de fluidos (capacidad del filtro y refrigerante) con cruce automático del vehículo.`

## Fuera de alcance

- La interfaz (T-0073).
- Login de IADA ni su búsqueda por matrícula.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna.

## Plan sugerido por agente

1. **backend**: proveedor, parser, cruce, endpoints, caché.
2. **qa**: tests con muestras y casos de HTML roto.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local: lookup + select con 5502NCV (Castrol) y comprobar iada.status = MATCHED (A5 50 TDI quattro 2020-2025).
```
