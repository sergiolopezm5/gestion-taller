---
id: T-0047
titulo: Validación de bodies y roles explícitos en todos los endpoints (SEC-03 y SEC-07)
fase: F4-lanzamiento
tipo: security
feature: F-USERS
prioridad: P1
estado: borrador
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [feature-analyst, security, backend, frontend, qa, security]
rama: fix/T-0047-validacion-y-roles
depende_de: [T-0041]
---

# T-0047 · Validación de bodies y roles explícitos (SEC-03 y SEC-07)

## Cómo lanzarlo

**Borrador**: antes, decidir con el usuario la matriz de roles y afinar con `/nuevo-prompt T-0047`. Después, `claude --model opus --effort high --permission-mode plan` y `/ejecutar T-0047`.
¿Por qué esta configuración? Cambia qué puede hacer cada rol en el día a día del taller: necesita decisión de producto y revisión de seguridad.

## Objetivo

- **SEC-07**: 37 endpoints aparecen como `cualquier-rol` en `docs/_generated/api-endpoints.md` (OT, fichajes, dashboard…): sin `@Roles`, `RolesGuard` deja pasar a todos (p. ej. un MECHANIC crea o edita OT). Poner `@Roles` explícito en cada uno según una matriz acordada.
- **SEC-03**: bodies sin validar en fichajes (`time-entries.controller.ts:103,128,138`) y sin `ValidationPipe` global ni `forbidNonWhitelisted`.
- Absorbe **T-0026** (borrador): RECEPTIONIST y ADMINISTRATION no pueden leer clientes ni vehículos. La matriz lo resuelve.

## Contexto mínimo (leer solo esto)

- `docs/architecture/security.md` SEC-03 y SEC-07; `docs/architecture/backend.md` (guards y DTOs).
- `docs/_generated/api-endpoints.md` — flags `cualquier-rol` (37 a 2026-12-06).
- `apps/backend/src/time-entries/time-entries.controller.ts:103,128,138`; `src/main.ts` (pipes).
- `docs/product/scope.md` y `glossary.md` (qué hace cada rol).

## Requisitos / criterios de aceptación (a afinar)

- [ ] Matriz endpoint × rol aprobada por el usuario y guardada en `docs/architecture/security.md` o un doc enlazado.
- [ ] `@Roles` en cada endpoint; `cualquier-rol` solo donde la matriz lo diga y marcado como intencionado en el generador de docs.
- [ ] DTOs con class-validator en fichajes; decidir `ValidationPipe` global con `whitelist` y `forbidNonWhitelisted` (comprobar que no rompe clientes).
- [ ] Frontend: oculta las acciones que el rol ya no puede hacer (sin pantallas rotas por 403).
- [ ] Tests: por endpoint cambiado, el rol permitido pasa y el no permitido da 403.
- [ ] Docs: SEC-03 y SEC-07 cerrados; T-0026 marcada como absorbida en `INDEX.md`.
- [ ] Changelog: por definir según la matriz (lo que cambie para cada rol).

## Fuera de alcance

- Roles nuevos o permisos configurables por taller.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- La matriz de roles: qué puede hacer MECHANIC con OT y fichajes; RECEPTIONIST y ADMINISTRATION con clientes, vehículos y compras.
- ¿`ValidationPipe` global o por controlador como hoy?

## Plan sugerido por agente

1. **feature-analyst**: proponer la matriz desde `scope.md` y el uso real; el usuario la aprueba.
2. **security**: revisar la matriz y los DTOs.
3. **backend**: `@Roles`, DTOs y pipe.
4. **frontend**: ocultar acciones.
5. **qa**: tests por rol.
6. **security**: revisión final.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../frontend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs && grep -c "cualquier-rol" docs/_generated/api-endpoints.md
```
