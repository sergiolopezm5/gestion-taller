---
id: T-0074
titulo: Fluidos, revisión de seguridad de la épica
fase: F5-features
tipo: security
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
agentes: [security, backend, qa, security]
rama: chore/T-0074-fluidos-seguridad-epica
depende_de: [T-0073]
---

# T-0074 · Fluidos, revisión de seguridad de la épica

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0074`.
**No lanzar hasta que T-0071, T-0072 y T-0073 estén mergeadas en `dev`.**
¿Por qué esta configuración? Integración externa sin contrato + tenant + datos a terceros: opus/high en modo plan, y `security` audita, se corrige y `security` vuelve a auditar.

## Objetivo

Revisión de `security` de toda la épica E-08 y corrección de lo que salga. Cada punto de abajo se contesta en el informe con evidencia (`fichero:línea` o test). Los hallazgos quedan en `docs/architecture/security.md`.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-08-fluidos-por-matricula/`: README, `analisis.md` y los `log.md` de T-0071 a T-0073 (qué se hizo de verdad; si difiere de los prompts, manda el código).
- `docs/architecture/security.md`: checklist y precedentes SEC-09, SEC-10 (matrícula sin codificar en la URL del proveedor), SEC-34 (redirecciones), SEC-38 (SSRF por URL elegida por el cliente).
- `docs/architecture/deployment-models.md` (variables, integraciones opcionales).
- `apps/backend/src/vehicle-fluids/`, `apps/backend/src/common/http/`, `apps/backend/src/vehicles/vehicles.service.ts` (`lookupPlate`) y la tarjeta de fluidos del frontend (T-0073).

## Requisitos / criterios de aceptación

- [ ] **SSRF**: todas las URLs salen de `FLUIDS_*`; sin URL, proveedor desactivado; sin redirecciones (`redirect:'error'`); parámetros codificados; nada del cliente entra en host, ruta ni cabeceras (el `Referer` de IADA es fijo).
- [ ] **Tenant**: `tenantId` del JWT en toda query de `VehicleFluidProfile` (upsert incluido); test A/B en `GET`, `lookup`, `select` y los endpoints de IADA; la caché en memoria de variantes y el límite de consultas llevan `tenantId` en la clave.
- [ ] **Ids del cliente**: `sourceVehicleId` y los ids de selector de IADA solo se aceptan si salieron de una consulta reciente de ese tenant y esa matrícula; `source` y `kind` validados con enum; matrícula normalizada y validada.
- [ ] **Datos a terceros**: solo la matrícula y ids de catálogo; `User-Agent` genérico; sin nombre del taller, cliente ni tenant en URLs o cabeceras.
- [ ] **HTML de terceros**: IADA se convierte a texto plano; sin HTML en `data Json` ni `dangerouslySetInnerHTML`; longitud máxima y número máximo de componentes al guardar; el front lo pinta como texto.
- [ ] **Límites y degradación**: límite por tenant y concurrencia global; 401/403/429/5xx, captcha y forma inesperada → «fuente no disponible» sin excepción; con interruptores (plan o taller) apagados no hay ninguna llamada de red (test con `fetch` espiado); `GET` sirve lo guardado; la OT nunca se bloquea.
- [ ] **Registros**: ningún log con cuerpo de respuesta, token anónimo de Castrol/TotalEnergies ni matrícula junto a datos del cliente.
- [ ] **Roles**: `@Roles()` explícito en cada endpoint, coherente con T-0071; el interruptor de Integraciones solo lo cambia ADMIN.
- [ ] Hallazgos P0/P1/P2 corregidos en esta tarea, cada uno con su test de regresión; los P3 aceptados con motivo.
- [ ] Docs: hallazgos como `SEC-56…` (SEC-55 ya existe) en `docs/architecture/security.md` (el último actual es SEC-55); `node scripts/docs/generate.mjs --check`; decisiones nuevas como `D-NNN` (siguiente libre: D-417).
- [ ] Changelog: `- AAAA-MM-DD · T-0074 · F-FLUIDS · Interno: revisión de seguridad de la consulta de fluidos por matrícula y correcciones.` (fecha de cierre).

## Fuera de alcance

- Funciones nuevas, cambiar de proveedor o acceso oficial con contrato.
- Motos, camiones y maquinaria.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna. Si aparece un P0/P1 que obligue a retirar una fuente, parar y preguntar.

## Plan sugerido por agente

1. **security**: auditoría de los puntos de arriba, informe con severidades.
2. **backend**: corregir P0/P1/P2.
3. **qa**: tests de regresión de cada corrección.
4. **security**: segunda pasada y alta de SEC-56… en `security.md`.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local: pnpm tenant:features --fluids-lookup off (sin red) y on (5502NCV, 1234BCD).
```
