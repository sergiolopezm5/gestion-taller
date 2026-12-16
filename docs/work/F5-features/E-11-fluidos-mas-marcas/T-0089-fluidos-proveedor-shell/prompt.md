---
id: T-0089
titulo: Fluidos, proveedor Shell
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
rama: feat/T-0089-fluidos-proveedor-shell
depende_de: [T-0088]
---

# T-0089 · Fluidos, proveedor Shell

> Borrador: se afina con `/nuevo-prompt T-0089` al terminar T-0088.

## Objetivo

Shell como fuente de datos (D-476): matrícula → variantes → capacidades, productos e imágenes, con su botón. Ojo: las imágenes vienen de `s3.amazonaws.com/oats.packshots/…`, un host compartido; la lista de `FLUIDS_IMAGE_HOSTS` tiene que admitir prefijo de ruta y comprobarlo también en cada redirección, no solo el host.

## Contexto mínimo

- `../analisis.md` de la épica, `../muestras/` y el `log.md` de T-0088.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm test && pnpm build
```
