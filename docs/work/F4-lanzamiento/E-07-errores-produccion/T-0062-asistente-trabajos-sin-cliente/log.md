# T-0062 · Log

## 2026-12-12 · Sesión 1 (Opus 5.5, orquestador; sin subagentes: backend de una capa)

Rama: `fix/T-0062-asistente-trabajos-sin-cliente` desde `dev`.

### Causa
- **«asignado» como Persona.** `cliente` es disparador fuerte del tokenizador y acepta minúsculas. `asignado` no estaba en `NOT_NAME`, así que «no tengo cliente asignado» se tokenizaba como `cliente [NOMBRE_1]` con `[NOMBRE_1]=asignado`, y `parseContact` lo aceptaba porque era un marcador emitido por el backend.
- **Dos trabajos en uno.** El prompt no tenía regla ni ejemplo para separar trabajos. El pipeline y el applier ya admiten de 1 a 10.

### Cambios
- `estimations/lib/job-text.ts`:
  - `NEGATED_BEFORE` + `isNegated()`: se salta el disparador si el texto anterior (ventana de 40 caracteres) acaba en «sin», «ningún/ninguno/a», «no», o «no tengo/tiene/tenemos/tienen/hay/tenéis», con un «el/la/un/una/ningún» opcional detrás.
  - `NOT_NAME` añade `no sin asignado asignada asignar desconocido desconocida ninguno ninguna todavia aun`.
- `assistant/lib/assistant-prompt.ts`:
  - La regla 4 se amplía: sin `[NOMBRE_n]`, `contact.name` es null.
  - Regla 9 nueva: un elemento de `jobs` por trabajo distinto, y las piezas o pasos de un mismo trabajo, juntos. Lleva ejemplos («aceite y pastillas» = 2, «aceite y filtro» = 1, «pastillas y discos delanteros» = 1) y un ejemplo completo de JSON con 2 trabajos y `contact:null`.
- Frontend: sin cambios. Sin contacto no hay chip de Persona (`assistant-entities.ts`: se omiten las etiquetas null), y la cabecera de la OT ya dice «Cliente sin asignar».

### Tests (regla 8)
- `personal-data.spec.ts`: 17 frases negadas en «no toca», 5 positivas en «detecta» (incluida «no tengo los datos del cliente Juan») y la frase literal de producción. Sin el arreglo fallan 15.
- `testing/phrases.ts`: OT con «no tengo cliente asignado, cambio de aceite y pastillas de freno» y LLM simulado → 2 servicios, sin `customerContactName`.
- `assistant/lib/assistant-prompt.spec.ts` (nuevo): la regla de separar, el contraejemplo, el ejemplo de 2 trabajos (con JSON válido) y la regla de `contact.name` null.

### Verificación
- `pnpm build`: OK.
- `pnpm test -- estimations assistant`: 55 suites y 2098 tests OK.
- eslint sin `--fix` sobre los ficheros tocados: los de assistant, limpios. `job-text.ts` y `personal-data.spec.ts` siguen con los mismos 24 avisos de prettier que ya había en `dev`, ninguno nuevo.
- Docker local: `docker compose down && docker compose up -d --build`. Backend en :3000 (health 200) y frontend en :8080.

### Guion manual con IA real (Groq o Gemini): pendiente de que lo dicte el usuario
| Frase | Esperado | Resultado |
|---|---|---|
| «Crear una orden de reparación a la matrícula 7874JZV. No tengo cliente asignado y el trabajo es revisar los frenos» | 1 trabajo (revisar frenos), sin chip de Persona | no probado (aprobado sin prueba con IA real) |
| «Abre una OT a la 9999 ZZZ, cambio de aceite y pastillas de freno» | 2 trabajos | no probado (aprobado sin prueba con IA real) |
| «Abre una OT a la 9999 ZZZ, cambio de aceite y filtro» | 1 trabajo | no probado (aprobado sin prueba con IA real) |

### Cierre (2026-12-12)

**Resultado:** hecho (código y tests verificados; guion con IA real pendiente)

**Decisiones**
- D-368 · seguridad · el tokenizador de nombres no captura tras un disparador negado (ventana de 40 caracteres) y `NOT_NAME` se amplía. Origen T-0062.
- D-369 · producto · sin contacto la OT mantiene «Cliente sin asignar»; no se usa «Sin nombre» (concreta D-364). Origen T-0062.

**Changelog**
- 2026-12-12 · T-0062 · F-VOICE · Asistente: separa varios trabajos dictados juntos y ya no inventa un cliente cuando dices que no lo tienes.

**Pendiente / riesgos**
- Usuario: ejecutar el guion con IA real (Groq o Gemini) en Docker local o en producción, o en la próxima sesión con IA; anotar el resultado en la tabla.
- Riesgo: la separación de trabajos depende del LLM (sin separador determinista, fuera de alcance).
