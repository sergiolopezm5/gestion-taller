---
id: T-0040
titulo: Lint de backend y frontend en verde y herramientas de release
fase: F4-lanzamiento
tipo: chore
feature: F-SAAS
prioridad: P1
estado: preparado
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: sonnet
  esfuerzo: medium
  modo: acceptEdits
  comando: claude --model sonnet --effort medium --permission-mode acceptEdits
agentes: [backend, frontend]
rama: chore/T-0040-lint-en-verde
depende_de: []
---

# T-0040 · Lint de backend y frontend en verde y herramientas de release

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode acceptEdits` desde la raíz del repo y escribe `/ejecutar T-0040`.
¿Por qué esta configuración? Mecánico y acotado: el qué está claro y no cambia comportamiento.

## Objetivo

En `/release-check` de v0.5.0 (D-309) el lint falló en las dos apps. El de backend, además, lleva `--fix` y reformatea ~134 ficheros al ejecutarlo, ensuciando el árbol del gate. Dejar `pnpm lint` en verde y sin efectos secundarios, y arreglar el extractor de notas del CHANGELOG, que no reconocía ids con sufijo (`T-0027b`).

## Contexto mínimo (leer solo esto)

- `apps/backend/package.json:15` — `"lint": "eslint ... --fix"`.
- Backend sin `--fix`: 2116 errores, 2099 de `prettier/prettier` (el código commiteado no sigue `.prettierrc`) y 17 que no se arreglan solos:
  - imports y variables sin usar en `src/prisma/tenant-prisma.ts:1`, `src/work-order-parts/work-order-parts.service.ts:11`, `src/work-orders/work-order-time-metrics.service.ts:6`, `src/work-slots/work-slots.service.ts:57-61`, y en DTOs y servicios de inspecciones, dashboard y calendario (`_encryptedPassword`, `_credentialIv`, `_credentialAuthTag`, `_phone`, `_notes`, `lineMap`, `Patch`, `ArrayUnique`, `DashboardWidgetDefinition`, `Create/UpdateInspectionTemplateItemDto`);
  - `prefer-const` en dos variables (`inventoryItemId`, `isPlaceholder`).
  - Lista completa: `cd apps/backend && pnpm exec eslint "{src,apps,libs,test}/**/*.ts" | grep -v prettier`.
- Frontend: 15 errores y 1 aviso, sobre todo `react-hooks/set-state-in-effect`, en `shared/ui/entity-picker.tsx:112`, `features/workOrders/components/signature-pad-field.tsx`, `work-order-tags-bar.tsx`, `features/settings/pages/settings-empresa-page.tsx` y los diálogos de editor de compras, recepciones, facturas, rectificativas y devoluciones de proveedor, `inventory/category-manager.tsx` y `supplier-product-panel.tsx`, `serviceTemplates/save-service-as-template-dialog.tsx`.
- `scripts/release/changelog-notes.mjs:18` — `ENTRY_PREFIX` exige `T-\d{4}`; en v0.5.0 hubo que reescribir `T-0027b` a mano.
- Memoria del proyecto: en encargos a agentes, eslint sin `--fix` sobre sus ficheros.

## Requisitos / criterios de aceptación

- [ ] **Formato en un commit aparte** dentro de la rama: `pnpm exec prettier --write "src/**/*.ts" "test/**/*.ts"` en backend, sin otros cambios, para que el diff de código se lea limpio. Anotar el hash en el log (sirve para `git blame --ignore-rev`; añadir `.git-blame-ignore-revs`).
- [ ] Backend: `"lint"` sin `--fix` y un `"lint:fix"` nuevo. Actualizar `CLAUDE.md` §Comandos y `docs/architecture/testing.md` si mencionan el comando.
- [ ] Backend: los 17 errores resueltos quitando lo que no se usa, o con prefijo `_` y la regla configurada para ignorarlo si el destructuring es intencionado (p. ej. para quitar secretos de un objeto). Sin `eslint-disable` salvo justificación en el log.
- [ ] Frontend: los 15 errores y el aviso resueltos sin cambiar el comportamiento visible. Para `set-state-in-effect`, preferir estado derivado, `key` para reiniciar o el handler del evento; si en algún caso el efecto es correcto, `eslint-disable-next-line` con el porqué.
- [ ] `changelog-notes.mjs` acepta `T-\d{4}[a-z]?` (y `—`), con test en `changelog-notes.test.mjs` que reproduzca el caso `T-0027b` (regla 8).
- [ ] `pnpm lint` en las dos apps: 0 errores, y `git status` limpio después de ejecutarlo.
- [ ] Tests: `pnpm test` del backend sin suites rojas nuevas respecto a `dev` (las de T-0041 pueden seguir); `pnpm test` y `pnpm build` del frontend en verde.
- [ ] Changelog: «Interno: lint de backend y frontend en verde; `pnpm lint` ya no reformatea; notas de release con ids de subtarea.»

## Fuera de alcance

- Cambiar reglas de eslint para silenciar errores reales.
- Los tests rojos del backend (T-0041).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **backend**: commit de formato; `lint` sin `--fix`; los 17 errores.
2. **frontend**: los 15 errores y el aviso.
3. Sesión principal: regex y test de `changelog-notes`, docs.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test; git status --short
cd ../frontend && pnpm lint && pnpm build && pnpm test; git status --short
cd ../.. && node --test scripts/release/changelog-notes.test.mjs
```
