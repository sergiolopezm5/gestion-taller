---
id: T-0085
titulo: Fluidos, imágenes de botes en la interfaz
fase: F5-features
tipo: ui
feature: F-FLUIDS
prioridad: P2
estado: preparado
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

## Cómo lanzarlo

`claude --model sonnet --effort medium --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0085`.
¿Por qué esta configuración? Una sola capa (frontend) con el contrato ya hecho (T-0084) y un componente nuevo acotado; el modo plan sirve para aprobar la maqueta (miniatura, nombre debajo, ampliación).

## Objetivo

En cada aceite de motor (recomendado y alternativas) se ve la imagen del bote con el nombre debajo («Castrol EDGE 0W-30»); al pulsarla se amplía. Sin imagen, o si falla, solo el nombre y sin hueco roto. Solo aceites de motor (D-452). La imagen llega únicamente por el endpoint autenticado del backend, nunca por una URL de terceros.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y los `log.md` de T-0084 (D-463 a D-466, contrato) y T-0082/T-0083.
- Contrato de T-0084: `GET /vehicle-fluids/images/:source/:productId?plate=` → 200 `image/webp` (≤ 512 px, `private, max-age=86400`, ETag); 404 `FLUIDS_IMAGE_NOT_FOUND` **idéntico para cualquier motivo** (sin imagen, no autorizado, descarga fallida, cola llena); 429 `FLUIDS_RATE_LIMITED` con `retryAfterSeconds`. `GET /vehicle-fluids` ya no manda `imageUrl` y añade `imageAvailable: boolean` en **todos** los productos (solo el del aceite de motor se puede pedir).
- `apps/frontend/src/features/vehicleFluids/model/types.ts:20` (`FluidProduct`: quitar `imageUrl`, añadir `imageAvailable?: boolean`).
- `apps/frontend/src/features/vehicleFluids/components/fluids-result.tsx:22-80` (`ProductName` y `ProductList`: recomendado + «Alternativas (N)») y `:120` (`FluidsResult` solo recibe `profiles`; falta pasar la matrícula) · `components/vehicle-fluids-card.tsx:140` (único sitio que lo monta, con `plate` del contexto).
- `apps/frontend/src/features/vehicleFluids/lib/group-components.ts:11` (`FluidEntry` ya lleva `source`, el del perfil: es el `:source` de la imagen).
- `apps/frontend/src/shared/api/http-client.ts:36` (`httpBlobRequest`: envía el JWT y lanza `ApiError` con `status` y `payload.code`) y `shared/api/query-keys.ts:27` (añadir la clave de imagen).
- `apps/frontend/src/components/ui/dialog.tsx` o `shared/ui/responsive-modal.tsx` (ampliación) y `components/ui/skeleton.tsx`; `docs/architecture/design-system.md`.
- CSP de producción `docker/proxy/caddy/common.caddy:13`: `img-src 'self' data: blob: https:`; con `blob:` las URL de objeto funcionan, sin tocar nada.

## Requisitos / criterios de aceptación

- [ ] **Hook** `useFluidProductImage({ plate, source, productId, fetchedAt, enabled })` en `features/vehicleFluids/hooks/`: `useQuery` con `httpBlobRequest('/vehicle-fluids/images/${source}/${productId}?plate=…')` con ambos segmentos y la matrícula codificados, clave nueva en `queryKeys` que incluye `fetchedAt` del perfil (al «Actualizar» se reintenta), `retry: false`, `refetchOnWindowFocus: false`, `staleTime` largo. Un 404 se trata como «sin imagen» (no es error visible); un 429 se trata igual y no se reintenta hasta pasado `retryAfterSeconds`. Crea la URL de objeto con `URL.createObjectURL` y la **libera** (`revokeObjectURL`) al desmontar o cambiar el blob.
- [ ] **Componente** `FluidProductImage` (miniatura pulsable con el nombre debajo): recomendado más grande (~96 px) y alternativas en miniatura (~64 px), en rejilla que se ajusta a móvil (2 columnas) sin desbordar; imagen con `object-contain`, fondo de token neutro y tamaño fijo para no saltar. Mientras carga, `Skeleton` del mismo tamaño; si no hay imagen o falla, **desaparece la miniatura y queda solo el nombre** (sin icono roto ni hueco).
- [ ] **Solo cuando puede existir**: se pide únicamente si `imageAvailable === true`, `productId` existe y el componente es de aceite de motor (`kind === 'ENGINE_OIL'`). Las alternativas piden su imagen **solo al desplegar «Alternativas»** (no antes), y como mucho se muestran las que ya hay (el backend limita la cola: 1 descarga activa y 8 en espera).
- [ ] **Ampliar**: al pulsar la miniatura (botón con `aria-label` «Ampliar imagen de {nombre}») se abre un diálogo (`Dialog`/`ResponsiveModal`) con la imagen grande, el nombre debajo y botón de cerrar; cabe en pantalla en móvil (altura máxima del viewport, `object-contain`), cierra con `Esc` y devuelve el foco a la miniatura. La imagen lleva `alt=""` si el nombre ya está en texto a su lado (sin duplicar al lector).
- [ ] **Nunca una URL de terceros**: se elimina `imageUrl` del tipo del front; no hay `<img src>` ni `background-image` con URLs externas en `features/vehicleFluids/` (solo `blob:` creadas del endpoint autenticado).
- [ ] `FluidsResult` recibe `plate` (la tarjeta se la pasa desde su contexto) y lo baja hasta cada producto junto con el `source` de la entrada y `fetchedAt` de su perfil; los consumidores actuales (ficha, sidebar y drawer) siguen funcionando.
- [ ] Solo tokens semánticos y primitivas del sistema de diseño (nada de hex ni `text-[Npx]`); táctil de 44 px mínimo en móvil; la miniatura no empuja ni rompe el pliegue del grupo de aceite de motor.
- [ ] **Tests** (Vitest + Testing Library, `httpBlobRequest` simulado): con `imageAvailable` pinta miniatura y nombre debajo; sin `imageAvailable` o sin `productId` no hay petición; refrigerante u otros tipos no piden imagen; 404 y 429 → solo nombre, sin error ni hueco; las alternativas no piden hasta desplegar; ampliar abre y cierra el diálogo; `revokeObjectURL` al desmontar; la URL de la petición lleva fuente, id y matrícula codificados; cambiar `fetchedAt` reintenta; ninguna `src` apunta a `http(s)://`.
- [ ] Docs: `node scripts/docs/generate.mjs` y fila F-FLUIDS de `docs/product/features.md`.
- [ ] Changelog: `- AAAA-MM-DD · T-0085 · F-FLUIDS · Nuevo: en «Fluidos y capacidades» se ve la imagen del bote de cada aceite de motor, con su nombre debajo, y se puede ampliar.`

## Fuera de alcance

- Cambios en el backend (si falta algo del contrato, parar y avisar).
- Imágenes de otros fluidos y precarga de imágenes al consultar.
- Guardar imágenes en el service worker o en IndexedDB.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna. Aviso para la prueba manual: los perfiles guardados antes de T-0081 no tienen ids de producto y no mostrarán imagen hasta «Actualizar»; y el backend solo descarga de los hosts de `FLUIDS_IMAGE_HOSTS` (castrol.com, www.castrol.com, total-cdn-lmdb.afineo.io y probablemente www.iada.es), que T-0084 no probó en red real.

## Plan sugerido por agente

1. **frontend**: tipos, hook, componente de miniatura y diálogo, integración en `ProductList` y paso de `plate`.
2. **qa**: tests de los casos anteriores y revisión en móvil con el stack local.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm test && pnpm build
cd ../.. && node scripts/docs/generate.mjs --check
grep -rn "imageUrl" apps/frontend/src && echo "QUEDA imageUrl" || echo "ok: sin imageUrl en el front"
# Manual en local (docker-compose up con FLUIDS_IMAGE_HOSTS y FLUIDS_IADA_SITE_URL; pnpm tenant:features --fluids-lookup on):
# 5502NCV → «Actualizar» con Castrol; ver el bote del recomendado, desplegar alternativas, ampliar; repetir en iPhone.
```
