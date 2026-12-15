---
id: T-0083
titulo: Fluidos, proveedores con logos y categoría de IADA
fase: F5-features
tipo: ui
feature: F-FLUIDS
prioridad: P2
estado: borrador
creado: 2026-12-15
epica: E-10
lanzar:
  modelo: sonnet
  esfuerzo: high
  modo: plan
  comando: claude --model sonnet --effort high --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0083-fluidos-ui-proveedores-iada-categoria
depende_de: [T-0081, T-0082]
---

# T-0083 · Fluidos, proveedores con logos y categoría de IADA

> Borrador: se afina con `/nuevo-prompt T-0083` cuando terminen T-0081, T-0082, con su contrato real.

## Objetivo

Al consultar fluidos, el mecánico elige de cuál proveedor consultar (D-450). Los logos de proveedor al pie del resultado ya existen (`fluids-provider-buttons.tsx`, T-0082, D-457); queda:

- Selector Turismos / Comerciales < 7,5 t (D-451) antes de la cascada de IADA; el cruce automático desde Castrol sigue funcionando.
- Decidir si el estado vacío («Consultar fluidos», que hoy usa la cascada automática del backend) se sustituye por los logos (D-450).
- Orden «consultados / restantes» de los proveedores.

Los logos son recursos estáticos del front, sin URLs externas en el código.

## Contexto mínimo

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y los `log.md` de las tareas de las que depende.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm test && pnpm build
```
