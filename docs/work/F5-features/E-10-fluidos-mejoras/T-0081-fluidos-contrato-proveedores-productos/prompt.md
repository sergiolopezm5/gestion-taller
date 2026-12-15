---
id: T-0081
titulo: Fluidos, contrato de proveedores y productos
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: en-curso
creado: 2026-12-15
epica: E-10
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa]
rama: feat/T-0081-fluidos-contrato-proveedores-productos
depende_de: []
---

# T-0081 · Fluidos, contrato de proveedores y productos

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo, en `dev`, y escribe `/ejecutar T-0081`.
¿Por qué esta configuración? Cambia el formato guardado de los perfiles y el protocolo con IADA (categoría): hay que decidir bien la compatibilidad con lo ya guardado.

## Objetivo

Dejar listo en el backend lo que necesitan T-0082 a T-0085: cada producto lleva su identificador de origen, su rol (recomendado o alternativa) y la referencia a su imagen; el front sabe qué proveedores están configurados; y IADA admite turismos y comerciales ligeros (< 7,5 t), que es donde están las furgonetas.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y los `log.md` de T-0071 y T-0072 (decisiones D-417 a D-426).
- `apps/backend/src/vehicle-fluids/lib/fluid-profile.types.ts` (`FluidProduct`, `FluidComponent`, `FluidProfileData` con `v: 1`).
- `apps/backend/src/vehicle-fluids/providers/castrol.provider.ts:92-111` (recomendado y `alternateProducts`; `packartUrl` e `id` del producto) y `providers/totalenergies.provider.ts` (`products[]` con `uid`, `brandName`, `packshot`).
- `apps/backend/src/vehicle-fluids/lib/iada-html.ts` (los enlaces `https://www.iada.es/product/<slug>/` se leen hoy solo como texto) y `providers/iada.provider.ts:55` (`params[CategoryID]: '1'` fijo).
- `apps/backend/src/vehicle-fluids/vehicle-fluids.service.ts:63` (`lookup` con `source` opcional y cascada), `iada.service.ts` y `iada-cache.ts` (ids servidos por taller, D-423).
- `apps/backend/src/vehicle-fluids/vehicle-fluids.controller.ts` (`GET /vehicle-fluids` devuelve `{enabled, profiles}`).

## Requisitos / criterios de aceptación

- [ ] `FluidProduct` pasa a `{ name, note?, productId?, role: 'RECOMMENDED' | 'ALTERNATIVE', imageUrl? }`. `productId` es el id de la fuente (Castrol `id`, TotalEnergies `uid`, IADA el slug de la URL de producto); `imageUrl` es la URL https de la imagen que da la fuente (Castrol `packartUrl[0]`, TotalEnergies `packshot`), solo texto validado (https, ≤ 300 caracteres), y para IADA queda vacía (su imagen se obtiene en T-0084 desde la página del producto). Los datos guardados antes (`v: 1`) siguen leyéndose: productos sin `productId` y el primero como recomendado; se normalizan al leer, sin migración de datos.
- [ ] Un solo producto `RECOMMENDED` por componente, y siempre el primero; las alternativas conservan el orden de la fuente y el tope actual (`MAX_ALTERNATES`).
- [ ] IADA: el parser conserva el slug de cada producto enlazado (solo si la URL es `https://www.iada.es/product/<slug>/`, con slug `[a-z0-9-]{1,100}`); cualquier otra URL se ignora.
- [ ] `GET /vehicle-fluids?plate=` devuelve además `providers: [{ source, configured }]` para las tres fuentes, para que el front muestre solo los proveedores que tienen URL por entorno. Sin datos nuevos del cliente.
- [ ] Categoría de IADA: `GET /vehicle-fluids/iada/makes?category=CARS|LCV` (por defecto `CARS`, como hoy) con enum validado y el id numérico de cada categoría tomado de `order=get_categories` (verificar en red real cuál es «vehículo comercial < 7,5 t» y dejarlo como constante documentada). Los ids de marca, modelo y tipo que se sirven al taller (`IadaTenantCache`) y la caché global del catálogo llevan la categoría en la clave. `models` y `types` heredan la categoría del id servido; `iada/select` no cambia.
- [ ] El cruce automático Castrol → IADA prueba `CARS` y, si no hay coincidencia única, `LCV`, dentro del presupuesto de 15 s existente (D-424); el resultado `AMBIGUOUS`/`NONE` indica la `category` de cada candidato o preselección.
- [ ] `lookup` sigue aceptando `source` (el front de T-0083 lo enviará siempre); sin `source` conserva la cascada actual para no romper nada. IADA no es fuente de `lookup` (se consulta por selectores).
- [ ] Tests: normalización de cada proveedor con las muestras (ids, rol, `imageUrl`); lectura de un perfil guardado antiguo; slug de IADA válido e inválido; `providers` según variables; categoría en las claves de caché (el id de una categoría no sirve en otra); aislamiento entre tenants intacto; límites y cupo sin cambios.
- [ ] Docs: `node scripts/docs/generate.mjs`; `docs/architecture/security.md` (SEC-55: nueva entrada de URL de imagen guardada como texto); `docs/product/features.md` (F-FLUIDS).
- [ ] Changelog: `- AAAA-MM-DD · T-0081 · F-FLUIDS · Interno: los fluidos distinguen producto recomendado y alternativas, y IADA admite vehículos comerciales ligeros (aún sin pantalla).`

## Fuera de alcance

- Descargar o servir imágenes (T-0084) y toda la interfaz (T-0082, T-0083, T-0085).
- Motos, camiones pesados y maquinaria.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Ninguna. Si la categoría de comerciales ligeros de IADA no existe o no incluye furgonetas al probar, parar y avisar.

## Plan sugerido por agente

1. **backend**: tipos, normalización, parser de slugs, categoría y cachés, `providers` en `GET`.
2. **qa**: tests con muestras y perfiles antiguos.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
cd ../.. && node scripts/docs/generate.mjs --check
# Manual en local: GET /vehicle-fluids?plate=5502NCV (providers) y GET /vehicle-fluids/iada/makes?category=LCV
```
