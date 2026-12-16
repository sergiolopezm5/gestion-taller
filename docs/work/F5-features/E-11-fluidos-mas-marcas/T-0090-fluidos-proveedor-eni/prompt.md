---
id: T-0090
titulo: Fluidos, proveedor Eni
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: borrador
creado: 2026-12-16
epica: E-11
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, frontend, qa, security]
rama: feat/T-0090-fluidos-proveedor-eni
depende_de: [T-0088]
---

# T-0090 · Fluidos, proveedor Eni

> Borrador: se afina con `/nuevo-prompt T-0090` al terminar T-0088.

## Objetivo

Ficha de Eni como fuente de datos (D-477), a partir del id de vehículo que da Castrol; sin su búsqueda por matrícula, que pide reCAPTCHA y no se toca. Usa `api.olyslager.com` (token y GraphQL) con la clave por entorno; pedir antes a Eni u Olyslager una clave propia en lugar de la de su web.

## Contexto mínimo

- `../analisis.md` de la épica, `../muestras/` y el `log.md` de T-0088.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm test && pnpm build
```
