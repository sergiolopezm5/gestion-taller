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

Al consultar fluidos, el mecánico ve los logos de Castrol, TotalEnergies e IADA (solo los configurados, según `providers` de `GET /vehicle-fluids`) y elige de cuál consultar (D-450). Si una consulta falla, se cancela o no se ha hecho, los proveedores restantes quedan como botones al final de «Fluidos y capacidades» para consultarlos después. IADA se consulta con un selector Turismos / Comerciales < 7,5 t (furgonetas) antes de marca, modelo y tipo (D-451); el cruce automático desde Castrol sigue funcionando. Los logos son recursos estáticos del front, sin URLs externas en el código.

## Contexto mínimo

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y los `log.md` de las tareas de las que depende.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm test && pnpm build
```
