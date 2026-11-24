# Producto · alcance

## Qué es

SaaS multi-tenant de gestión de talleres mecánicos (UI en español). Cada taller es un `Tenant` aislado. En producción en un taller real (v0.2.0, 2026-11-17, ver `deployment-vps.md`). Objetivo siguiente: **lanzar a más talleres clientes** → seguridad empresarial, UI coherente y tests de regresión.

## Modelos de negocio y despliegue

- **SaaS**: en la nube, en un dominio propio y bajo control del proveedor. Hoy los talleres se dan de alta a mano; en el futuro, con una web pública y pagos, los talleres se registran solos y su suscripción queda vinculada a su tenant.
- **Dedicado**: instancia personalizada para un cliente, en su dominio o servidor, o en un PC local.
- **Plataforma** (privada, solo el proveedor y el equipo de desarrollo): una **app separada** en este repo, con su BD, sus usuarios y su dominio. Registra, configura, suspende y actualiza a todos los clientes, SaaS y dedicados. Nunca se instala en casa de un cliente. ADR 0003.
- Detalle y reglas: `architecture/deployment-models.md`.

## Usuarios y roles (`enum Role`)

| Rol | Quién | Uso típico |
|---|---|---|
| SUPERADMIN | Usuario principal del taller (el dueño), creado con el tenant. **Solo dentro de su tenant** (D-008); hasta T-0001 también abre `/admin` | Todo lo de ADMIN (`roles.guard.ts`) + limpieza de datos, usuarios, actualizaciones de la app (futuro) |
| ADMIN | Dueño / jefe de taller | Todo lo del taller: ajustes, compras, facturación |
| RECEPTIONIST | Recepción | Citas, recepción del vehículo, agenda, planificación |
| ADMINISTRATION | Administración | Facturas de proveedor, documentos, planificación |
| MECHANIC | Mecánico | Sus trabajos, fichajes, piezas, inspecciones |

Los operadores del proveedor no son usuarios de la app del taller: tienen cuenta en la plataforma.

Matriz de acceso real por endpoint: `_generated/api-endpoints.md`. En frontend: guards `isOperativeRole`, `canAccessWorkflow`… en `apps/frontend/src/app/router.tsx`.

## Flujo de negocio (extremo a extremo)

1. **Cita** en agenda (manual o importada de iCloud) con trabajos y huecos sugeridos por capacidad (mecánicos/elevadores).
2. **Recepción** del vehículo → crea la **OT**: entrada, firma de consentimiento, autocompletado por matrícula.
3. La OT recibe **servicios + mano de obra** (plantillas), estimación de horas (IA/historial) e **inspecciones**.
4. **Planificación**: vista Hoy / organizador / autoplanificación asignan mecánico y elevador. Seguimiento en **Workflow** (kanban) y **pantallas TV**.
5. Mecánicos **fichan** sobre trabajos y los marcan hechos.
6. **Piezas**: del stock o "placeholder" → solicitud de compra → pedido → albarán (entrada a stock y estantería de la OT).
7. **Factura de proveedor** conciliada con albaranes; devolución/rectificativa si procede.
8. OT terminada → **salida** del vehículo → **factura** al cliente con numeración.

## Dentro del alcance

Taller único por tenant; SaaS multi-tenant e instancias dedicadas; operaciones de recepción, planificación, ejecución, compras, inventario, facturación básica, pantallas TV, integración de calendario (importación) y estimación IA opcional.

## Fuera de alcance (hoy)

- Contabilidad completa, TPV.
- Pagos o suscripciones: fuera de alcance hoy; previstos con el autorregistro en SaaS (roadmap F5).
- Multi-sede dentro de un tenant.
- App móvil nativa (la web es responsive).
- Portal del cliente final.

Cualquier petición fuera de alcance pasa por el agente `feature-analyst` antes de planificarse.

## Restricciones no negociables

- Aislamiento total entre tenants (ver `architecture/security.md`).
- Un solo código para SaaS e instancias dedicadas (`architecture/deployment-models.md`). PostgreSQL.
- Copy de interfaz en español.
- TV: montaje horizontal 16:9 y lectura a distancia.
