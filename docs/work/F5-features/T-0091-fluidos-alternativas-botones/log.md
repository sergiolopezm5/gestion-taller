# T-0091 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-12-16 · iteración 1 · opus/high (sin subagentes)

**Resultado:** alternativas de Shell en su bloque y botones de proveedor en una lista. Pendiente: prueba manual del usuario, commit y merge.

**Causa**
- Shell da las «Recomendaciones alternativas» y la condición del recomendado como `app_note` (`altrec_*`, `cond-*`) enlazadas por `note_ref`; `shell.provider` las guardaba como notas del componente y la tarjeta las junta en la cabecera del tipo (`sharedInfo`). Además `cleanText` las cortaba a 200 (la del A4 mide 285; la muestra tenía «Hel…» por eso).

**Cambios**
- `apps/backend/src/vehicle-fluids/providers/shell.provider.ts` — notas por papel según el prefijo del id; `altrec_*` leída hasta 2000 y partida por `;` y ` / `; trozos con «…» fuera; condición `cond-*` como nota de todos los productos de la aplicación; índice nombre → id e imagen; sin productos, todo sigue como nota.
- `lib/fluid-profile.types.ts`, `lib/text.ts` — `byCondition` en el producto: `finalizeComponents` compara nombre + nota; `storedProduct` la conserva.
- `fluid-profile.store.ts` — `toComponentView` no la envía al cliente.
- `testing/fixtures/shell-equipment-FawEcAxbo.json` — nota `altrec_2_1` completa (respuesta real del 2026-12-16).
- `apps/frontend/src/features/vehicleFluids/components/fluids-provider-buttons.tsx` — lista única (pendientes, IADA última; webs; consultados con `grayscale opacity-60` y `RotateCw`); `showData` para el límite alcanzado. `fluids-web-links.tsx` borrado (sus enlaces van aquí).
- `vehicle-fluids-card.tsx`, `fluids-result.tsx` — sin la línea «consultado el …».
- `settings-integraciones-page.tsx` — el texto de privacidad ya no cita «Abrir en su web».
- `assets/motul.png` — recortado al rectángulo rojo (tenía un fondo de cuadros pintado), 250x68.
- Tests: `shell.provider.spec` (fallo reproducido: notas vacías, alternativas, mezclas, «C2/C3», trozo cortado, sin productos), `text.spec` (repetidos por condición, relectura, vista); front `vehicle-fluids-{card,motul,shell,eni}`, `fluids-quick-access`, `settings-integraciones-fluids`.

**Decisiones**
- D-504 y D-505 en `decisions/LOG.md`.

**Verificación**
- Backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 205 suites / 5105.
- Frontend: `pnpm lint` ✅ · `pnpm test` ✅ 175 ficheros / 1510 · `pnpm build` ✅.
- `node scripts/docs/generate.mjs --check` ✅ (frontend-map regenerado).

**Pendiente / riesgos**
- Perfiles de Shell ya guardados: siguen con las notas en la cabecera hasta volver a pulsar Shell (sin migración; Shell no está activado en producción).
- Con muchas alternativas, Shell llega al tope de 10 productos por componente (A4: 11 → 10).

## 2026-12-16 · iteración 2 · opus/high (sin subagentes)

**Resultado:** el usuario probó el Megane IV (Shell `FawEcBTCO`): cuatro bloques de Shell en el aceite, dos en el refrigerante y la cabecera llena de notas de intervalos. Corregido.

**Causa**
- Shell da una aplicación por grupo de motores (`display_coption`: «Código del motor: K9K-854 y … EURO 6b») o por tipo de mantenimiento (A4: «Fixed interval…»); cada una era un componente. Cada aplicación repite 4 notas `lube` de intervalos por régimen y código de equipo. Ya pasaba antes de T-0091; con alternativas se nota más.

**Cambios**
- `shell.provider.ts` — `mergeApplications`: junta por tipo + nombre; recomendado el de la primera; producto ausente en la primera = nota con la condición de su aplicación; notas sin repetir; intervalo, el primero; capacidad distinta = rango «5,7-5,9 L» sin `capacityL`. Notas `lube` que no son `cond-`/`altrec_` fuera; las `capacity` se quedan.
- `testing/fixtures/shell-equipment-FawEcBTCO.json` — respuesta real del Megane (2026-12-16, sin tokens).
- `shell.provider.spec.ts` — test del Megane (reproduce el fallo); A4 con un solo «Motor»; A5 sin notas de intervalos; capacidades con nombres distintos para no juntarse.

**Decisiones**
- D-506 (el usuario: indicar el motor y quitar las notas de intervalos).

**Verificación**
- Vivaro (`FawEcAykJ`, respuesta real): aceite con recomendado ＞-30°C y 3 alternativas ＞-25°C; refrigerante con 2 mezclas; sin notas.
- Backend: `pnpm lint` ✅ · `pnpm build` ✅ · `pnpm test` ✅ 205 suites / 5106. Front sin cambios en esta iteración.

**Pendiente / riesgos**
- Al juntar, el recomendado de la primera aplicación no dice para qué motores vale (en el Megane, todos salvo K9K-854 Euro 6b).
- Los perfiles de Shell guardados se corrigen al volver a pulsar Shell.

**Cierre:** aprobada por el usuario el 2026-12-16; commit y merge en `dev` (sin push).
