# 0011 · HTML de IADA con node-html-parser, solo texto

**Fecha:** 2026-12-14 · **Estado:** aceptada

## Contexto
El buscador de IADA devuelve HTML (listas de marcas, modelos, tipos y recomendaciones) sin contrato. Hay que extraer datos de él sin ejecutarlo y sin guardar ni reenviar marcado de un tercero.

## Decisión
Se usa `node-html-parser` (9.0.22) para recorrer el HTML. Solo se extrae texto, que pasa por `cleanText` y `finalizeComponents`. Ni el HTML ni sus fragmentos se guardan ni se devuelven al cliente.

## Consecuencias
- (+) Librería ligera, sin dependencias y sin ejecución de scripts.
- (+) Lo que llega al taller es texto plano validado.
- (−) Un cambio grande en el marcado de IADA degrada a `UNAVAILABLE`.
- (−) Una dependencia nueva que vigilar en `pnpm-lock.yaml`.

## Alternativas descartadas
- Expresiones regulares sobre el HTML — frágiles ante cambios de maquetación.
- jsdom — pesado, y ejecuta scripts de la página.
- Guardar o reenviar el HTML tal cual — expone marcado de terceros al cliente.
