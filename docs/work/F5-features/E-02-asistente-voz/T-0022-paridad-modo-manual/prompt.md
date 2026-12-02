---
id: T-0022
titulo: Paridad del asistente con el modo manual (back y front)
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P1
estado: preparado
creado: 2026-12-02
epica: E-02
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa]
rama: feat/T-0022-paridad-asistente
depende_de: [T-0019b]
---

# T-0022 · Paridad del asistente con el modo manual (back y front)

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0022`.
¿Por qué esta configuración? Toca resolución, aplicación (escritura en OT, stock y precios) y UI a la vez, con decisiones de criterio (unidades, tarifa, qué es una OT abierta). Modo plan para fijarlas antes de escribir. La revisión de `security` es la de T-0020, al final de la épica (D-141), pero el cambio de crear OT sin vehículo y el de buscar OT por texto se revisan allí con especial atención.

## Objetivo

Que lo que se dicta acabe en la OT **igual de bien que si se hubiera hecho a mano**: sin cantidades en la unidad equivocada, con importe en la mano de obra, sin perder lo que se dijo y sin las trabas del diseño original. **Se igualan los datos, no los permisos** (D-139): siguen D-092 (aprobación de ADMIN), D-093 (crear OT solo R, A y SA), D-098 (un borrador = una OT) y D-103. **Prioridad P1**: el bug de unidades guarda datos falsos en producción y se corrige primero y con test.

Fuente: `docs/work/F5-features/E-02-asistente-voz/ampliacion-paridad-y-citas.md` §1 (inventario manual frente a asistente, hecho el 2026-12-02; las líneas citadas allí pueden haberse movido).

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-02-asistente-voz/ampliacion-paridad-y-citas.md` §1 y §3 (fila de T-0022) y D-139 en `docs/decisions/LOG.md`
- `docs/work/F5-features/E-02-asistente-voz/T-0019-frontend-asistente-voz/log.md` (cierre de T-0019b: qué hay y qué quedó pendiente) y `T-0018-backend-asistente-voz/log.md`
- `apps/backend/src/assistant/assistant-applier.registry.ts` — `ADD_MATERIAL` (`:230-275`: no envía `unit` salvo en placeholder; `WorkOrderPartsService.create` impone `material.unit`), `ADD_LABOR` (`:195-225`, sin tarifa) y `CREATE_WORK_ORDER` (`~:300`)
- `apps/backend/src/assistant/assistant-resolver.service.ts` — búsqueda de vehículo por 4 dígitos (`~:849`), tope de OT abiertas (`:133`, `:250`), resolución de material y de trabajo (`:700-830`), labores asignadas al autor (`~:1210-1300`) y crear OT (`~:890-965`)
- `apps/backend/src/assistant/lib/assistant-actions.parser.ts` (`:119`, `:161`, `:178`: `note` que luego se pierde), `lib/clock-parser.ts` y `assistant.types.ts` (`AssistantResolvedPatch`)
- `apps/backend/src/work-orders/work-orders.service.ts:371-520` y `dto/create-work-order.dto.ts:52-60` — OT con `vehiclePlateText` y contacto temporal, sin vehículo ni trabajos; `work-orders/lib/work-order-edit-guard.ts:17` (el único bloqueo real: `invoicedAt`)
- `apps/backend/src/work-order-services/work-order-services.service.ts:468-540` (crear labor con `rateSnapshot`) y `prisma/schema.prisma` (`ServiceTemplateLabor.rateSnapshot`, `WorkOrderServiceLabor.rateSnapshot`); no hay tarifa por defecto en `TenantSettings`
- Frontend: `apps/frontend/src/features/assistant/components/` (tarjetas de MO, material, crear OT, `doubt-picker.tsx`), `lib/draft-edits.ts` y `hooks/use-draft-editor.ts`; referencia del modo manual: `features/workOrders/components/create-work-order-form.tsx` y `features/timeEntries/components/start-timer-modal.tsx`

## Requisitos / criterios de aceptación

**A. Bugs de datos (primero, cada uno con un test que lo reproduce: regla 8)**
- [ ] **Unidades.** «500 ml» sobre un material en L, o «2 kg» sobre uno en g, ya no se guarda como 500 L ni 2 g. Con conversión posible (ml↔L, g↔kg, mm↔m si existen) se convierte la cantidad y la tarjeta enseña el resultado («0,5 L»); sin conversión posible (p. ej. «1 L» de un material en ud) no se ofrece la duda: queda bloqueada con motivo. El applier envía lo resuelto y no depende de que `WorkOrderPartsService` lo adivine
- [ ] **Mano de obra con importe.** La línea nace con tarifa cuando hay una de donde sacarla (ver "Decisiones abiertas") y, si no, la tarjeta lo dice («Sin tarifa: no tendrá importe») y permite teclearla, con el mismo cálculo que el modo manual (`rateSnapshot`, `subtotalSnapshot`)
- [ ] **Datos dictados que se pierden.** La `note` de `ADD_LABOR` llega a la línea, las `notes` del fichaje al fichaje y el `serviceTemplateId` de cada trabajo de una OT nueva al crearla (hoy resuelto y descartado)
- [ ] **Material sin trabajo.** Si el trabajo es ambiguo, o la OT tiene varios y no se dicta, se pregunta como en la mano de obra (duda con opción «Sin trabajo concreto»); con un único trabajo en la OT y sin pista, se elige solo y se muestra

**B. Resolución**
- [ ] **Matrícula sin 4 dígitos** (extranjeras, ciclomotores, históricas): se encuentra el vehículo igualmente comparando la matrícula normalizada completa en los dos lados, y la búsqueda parcial por dígitos solo se usa cuando de verdad solo hay dígitos
- [ ] **Buscar la OT.** La duda de OT deja de limitarse a las 10 más recientes: lista con las más recientes y un campo de búsqueda (matrícula, número interno, título, cliente) que consulta el backend con límite y paginación; la selección se verifica en el tenant
- [ ] **Criterio único de «OT abierta»**, definido en un solo sitio del backend y reutilizado por fichaje, MO, material y crear OT, y documentado en `architecture/` (ver "Decisiones abiertas")
- [ ] **Labores para ADMIN.** Un ADMIN o SUPERADMIN ve todas las labores del trabajo, no solo las asignadas a él; un MECHANIC sigue viendo solo las asignadas o libres como `startOwn`. Se corrige la línea 103 del `spec.md` (`startOwn` rechaza a un mecánico en una labor sin asignar)
- [ ] **Trabajos en cualquier estado** como destino de MO y material, como el modo manual, con **aviso** (no bloqueo) si el trabajo está cerrado o cancelado

**C. Crear OT sin las trabas del diseño** (D-139; deja sin efecto «Da de alta el vehículo primero», D-138)
- [ ] **Sin vehículo dado de alta:** crea la OT con matrícula temporal (`vehiclePlateText`) y contacto temporal (`customerContactName`/`Phone` si se dictan), igual que `create-work-order-form.tsx`. Si la matrícula existe, se usa el vehículo y se hereda el cliente
- [ ] **Sin trabajos:** se permite y el backend crea el «Servicio» de 0 minutos como en el manual; la tarjeta lo explica
- [ ] **Sin matrícula dictada:** la tarjeta ofrece elegir vehículo de una lista con búsqueda (misma pieza que la duda de OT) o escribir una matrícula temporal
- [ ] El aviso «ya tiene una OT abierta» se mantiene como aviso. Un RECEPTIONIST puede crear la OT aunque no pueda leer vehículos (ver T-0026): la resolución usa el servicio del asistente en el tenant, no el endpoint

**D. Frontend**
- [ ] Tarjetas actualizadas: material (unidad convertida y duda de trabajo), MO (tarifa editable y nota), crear OT (temporal o vehículo elegido, sin trabajos, buscador) y duda de OT con buscador (`EntityPicker`)
- [ ] La lógica pura nueva (validación de tarifa y cantidades, construcción del `PATCH`, texto de conversión) en `features/assistant/lib/`, sin runner (D-132)
- [ ] Solo tokens y primitivas del design system; `pnpm build` en verde y `pnpm lint` sin errores nuevos en lo tocado

**E. Calidad**
- [ ] Tests (backend): conversión de unidades con tabla de casos, bloqueo sin conversión, tarifa desde plantilla y sin plantilla, notas y plantilla que llegan a la línea, matrículas extranjeras, buscador de OT con límite, criterio de OT abierta (facturada, cancelada, entregada), labores por rol, crear OT temporal y sin trabajos con la matriz de roles (R, A, SA sí; M y AD bloqueado), aislamiento de ids nuevos (`PATCH` con vehículo, OT o trabajo de otro tenant)
- [ ] Las 36 frases de `assistant-phrases.spec.ts` siguen en verde y se añaden las de este alcance (unidades, matrícula extranjera, OT sin vehículo)
- [ ] Docs: `node scripts/docs/generate.mjs`; `features.md` F-VOICE; `spec.md` (corregir la línea 103 y las reglas cambiadas); la definición de OT abierta
- [ ] Changelog: **Corregido:** el asistente de voz guardaba el material en la unidad del catálogo en vez de la dictada («500 ml» salía como 500 L). **Nuevo:** el asistente crea órdenes sin vehículo dado de alta, calcula el importe de la mano de obra y permite buscar la orden

## Fuera de alcance

- Cambiar permisos o endpoints existentes (D-092, D-093, D-098), fichar a otro mecánico y la plantilla completa (`from-template`)
- Citas por voz (T-0023 a T-0025) y el bug de lectura de clientes y vehículos para R y AD (T-0026)
- Probar en móvil (HTTPS, T-0021), Vitest (F2) y la revisión final de `security` (T-0020)
- Normalizar «un/uno» delante de dígitos y el cambio de «Cita» por «Matrícula» de la transcripción: van al juego de frases de T-0020

## Decisiones abiertas (preguntar al usuario antes de implementar)

- **De dónde sale la tarifa de la MO.** No hay tarifa por defecto en el taller; solo la de la plantilla de servicio (`ServiceTemplateLabor.rateSnapshot`) o la que se teclea. Recomendación: la de la plantilla si el trabajo encaja con una; si no, sin tarifa con aviso y campo editable en la tarjeta, **sin inventar una tarifa global**. Alternativa: añadir una tarifa por defecto en Ajustes (cambio de schema y de UI fuera de esta tarea)
- **Qué es una OT abierta.** Hoy el backend solo bloquea si está facturada, el modal de fichar oculta DONE y CANCELLED pero muestra DELIVERED, y el asistente excluye DELIVERED y CANCELLED. Recomendación: destino válido = no facturada y no CANCELLED, con aviso si está DELIVERED o DONE, para igualar el modo manual sin permitir apuntar a una orden anulada
- **Conversión de unidades.** Recomendación: conversión exacta solo dentro de la misma magnitud (ml↔L, g↔kg); cualquier otra combinación, bloqueo con motivo

## Plan sugerido por agente

1. **backend**, punto de control A: bugs de la sección A, cada uno con su test que falla antes y pasa después (unidades primero). Parar y mostrar al usuario el resultado antes de seguir
2. **backend**, punto de control B: resolución (matrícula, buscador de OT, criterio único, labores por rol, material sin trabajo, trabajos en cualquier estado) y punto de control C: crear OT sin las trabas
3. **frontend**: tarjetas, buscador y tarifa, contra el contrato nuevo ya cerrado en el backend
4. **qa**: tablas y tests a la vez que cada punto de control, y la actualización del juego de frases

## Verificación

```bash
cd apps/backend
pnpm build
pnpm test -- assistant
pnpm test -- work-order-parts
pnpm test -- work-orders
cd ../frontend && pnpm build && pnpm lint
cd ../.. && node scripts/docs/generate.mjs --check
# Manual con el stack local (voiceAi activado): "500 mililitros de aceite 5W30" sobre un material en litros
# → la tarjeta dice 0,5 L y la línea de la OT queda en 0,5 L; MO con plantilla → con importe;
# "abre una OT a la 1234 BCD" con una matrícula que no existe → OT con matrícula temporal
```
