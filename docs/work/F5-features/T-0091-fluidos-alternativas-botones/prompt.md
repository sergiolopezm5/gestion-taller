---
id: T-0091
titulo: Fluidos, alternativas de Shell y botones de proveedor
fase: F5-features
tipo: fix
feature: F-FLUIDS
prioridad: P2
estado: hecho
creado: 2026-12-16
epica: —
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: []
rama: fix/T-0091-fluidos-alternativas-botones
depende_de: [T-0090]
---

# T-0091 · Fluidos, alternativas de Shell y botones de proveedor

Pedido por el usuario tras probar E-11 (capturas del Opel Vivaro).

## Objetivo

1. **Fallo:** en aceite de motor y refrigerante salen en la cabecera común del fluido unas «Recomendaciones alternativas» sin marca, y Shell no tiene alternativas en su bloque. Son de Shell: llegan como notas de texto (`app_note` `altrec_*`), no como productos. Pasarlas a alternativas de Shell, con su condición como nota.
2. **UI:** el final de «Fluidos y capacidades» es una sola lista de botones sin textos: por consultar (IADA la última), webs externas con su icono y, al final, los ya consultados en gris con icono de recargar. Sin «X: consultado el …» ni la frase de privacidad de los enlaces.

## Criterios de aceptación

- [x] Las notas `altrec_*` y `cond-*` de Shell no salen en las notas del componente cuando hay productos; se leen enteras (pasan de 200 caracteres).
- [x] Cada producto + condición es una alternativa, aunque se repita el nombre (mezclas del refrigerante); repetidos con la misma condición, una vez. «Todas las temperaturas» no se muestra.
- [x] Id e imagen de una alternativa, los del producto del mismo nombre en la respuesta.
- [x] El resto de proveedores siguen quitando repetidos por nombre; lo guardado se relee igual.
- [x] Un solo bloque de Shell por fluido aunque Shell dé una ficha por grupo de motores; el motor, en los productos que no valen para todos; sin las notas de intervalos.
- [x] Lista única de botones con el orden pedido; consultados en gris, con icono y pulsables; `aria-label` por botón.
- [x] Con el límite alcanzado solo quedan los enlaces; sin proveedores, el aviso y los enlaces.

## Changelog

- Correcciones: las alternativas de Shell salen en su bloque, con la condición de cada una.
- Mejoras: botones de proveedor en una sola fila, sin textos, con los consultados al final.
