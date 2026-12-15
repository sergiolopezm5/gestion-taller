---
id: T-0085
titulo: Fluidos, imágenes de botes en la interfaz
fase: F5-features
tipo: ui
feature: F-FLUIDS
prioridad: P2
estado: borrador
creado: 2026-12-15
epica: E-10
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: plan
  comando: claude --model sonnet --effort medium --permission-mode plan
agentes: [frontend, qa]
rama: feat/T-0085-fluidos-imagenes-botes-ui
depende_de: [T-0082, T-0084]
---

# T-0085 · Fluidos, imágenes de botes en la interfaz

> Borrador: se afina con `/nuevo-prompt T-0085` cuando terminen T-0082, T-0084, con su contrato real.

## Objetivo

En cada aceite de motor (recomendado y alternativas) se ve la imagen del bote con el nombre debajo (p. ej. «Castrol EDGE 0W-30»); al pulsarla se amplía. Sin imagen o si falla la descarga, solo el nombre (sin hueco roto). Solo aceites de motor por ahora (D-452). Texto alternativo con el nombre del producto; en móvil la ampliación cabe en pantalla.

## Contexto mínimo

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y los `log.md` de las tareas de las que depende.

## Condiciones heredadas de T-0081 (revisión de `security`, 2026-12-15)

- Nunca pintar `imageUrl` del perfil directamente (ni en `<img src>` ni en `background-image`): la imagen llega solo por el endpoint autenticado de T-0084.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm test && pnpm build
```
