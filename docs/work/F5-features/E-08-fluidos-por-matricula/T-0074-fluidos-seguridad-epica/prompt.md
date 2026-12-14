---
id: T-0074
titulo: Fluidos, revisión de seguridad de la épica
fase: F5-features
tipo: security
feature: F-FLUIDS
prioridad: P2
estado: borrador
creado: 2026-12-14
epica: E-08
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [security, backend, qa]
rama: chore/T-0074-fluidos-seguridad-epica
depende_de: [T-0073]
---

# T-0074 · Fluidos, revisión de seguridad de la épica

> Borrador: se afina con `/nuevo-prompt T-0074` al terminar T-0073.

## Objetivo

Revisión de `security` de toda la épica E-08 y corrección de lo que salga: SSRF (URLs por entorno, sin redirecciones), aislamiento entre tenants en `VehicleFluidProfile`, verificación de los ids de variante y de tipo que llegan del cliente, datos enviados a terceros (solo la matrícula), HTML de terceros sin renderizar, límites de consulta, degradación sin red y con interruptores apagados, y registros sin datos del cliente. Alta de los hallazgos en `docs/architecture/security.md`.

## Contexto mínimo

- `docs/work/F5-features/E-08-fluidos-por-matricula/` (README, `analisis.md` y los `log.md` de T-0071 a T-0073).
- `docs/architecture/security.md` (tabla de riesgos) y `docs/architecture/deployment-models.md`.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm build
```
