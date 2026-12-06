---
id: E-05
titulo: Gate de release en verde y riesgos abiertos de la app del taller
fase: F4-lanzamiento
features: [F-SAAS, F-AUTH, F-USERS, F-PROC, F-CFG, F-DASH]
estado: preparado
creado: 2026-12-06
---

# E-05 · Gate de release en verde y riesgos abiertos de la app del taller

## Objetivo

Resolver todo lo que `/release-check` de v0.5.0 marcó y el usuario aceptó solo para esa versión (D-309): lint de backend y frontend en rojo, 21 tests del backend en rojo más uno que falla a ratos, el P0 SEC-02, Node 20 sin soporte, los P3 de la revisión de `security` y los P1 abiertos de la app del taller (SEC-03 a SEC-07). Al terminar, la siguiente release pasa el gate sin excepciones y la app del taller no tiene P0 ni P1 abiertos que le sean propios.

## Decisiones de partida

- v0.5.0 se publicó aceptando SEC-02, el lint en rojo y los tests que ya fallaban en v0.4.1 (D-309). La próxima release no repite la excepción.
- Primero el gate (T-0040, T-0041) para que el resto de tareas se verifique con lint y tests en verde.

## Tareas (en orden)

| Orden | Tarea | Qué entrega | Depende de | Estado |
|---|---|---|---|---|
| 1 | T-0040 · Lint en verde y herramientas de release | `pnpm lint` de back y front en verde, `lint` sin `--fix`, `changelog-notes` acepta `T-NNNNx` | — | preparado |
| 2 | T-0041 · Tests del backend en verde | 0 suites en rojo, sin tests dependientes de la fecha, `push-http` estable | — | preparado |
| 3 | T-0042 · Límite de intentos en el login (SEC-02, P0) | Rate limit por IP y por cuenta en `/auth/login` con espera creciente; SEC-14 de paso | T-0040, T-0041 | preparado |
| 4 | T-0043 · Node LTS y dependencias (SEC-45) | Imágenes en Node 22/24 LTS por digest, `react-router` ≥ 7.18.3, avisos moderate del audit resueltos | T-0041 | preparado |
| 5 | T-0044 · P3 de la revisión de v0.5.0 | `workflow-alerts` con `take`, marca/modelo sin caracteres de control, `mechanicName` en SEC-37 | T-0041 | preparado |
| 6 | T-0045 · FK cruzadas entre talleres en líneas de documentos (SEC-04, P1) | Cada id de línea verificado contra el tenant, con test de aislamiento | T-0041 | preparado |
| 7 | T-0046 · Revalidar y revocar el JWT (SEC-05, P1) | Usuario borrado, desactivado o degradado pierde el acceso sin esperar a la caducidad | T-0041 | preparado |
| 8 | T-0047 · Validación y roles explícitos (SEC-03 y SEC-07, P1) | DTOs validados en fichajes y `@Roles` en los 37 endpoints `cualquier-rol`; absorbe T-0026 | T-0041 | borrador |
| 9 | T-0048 · CSP completa (resto de SEC-06, P1) | CSP aplicada (no `Report-Only`) sin romper la app, TV ni PWA | T-0043 | preparado |

- `borrador` = falta una decisión de producto antes de lanzarla (la matriz de roles por endpoint de T-0047). Se afina con `/nuevo-prompt T-0047`.
- Cada tarea tiene su carpeta aquí dentro (`T-NNNN-slug/`) y se lanza sola, en su propia conversación.
- T-0042, T-0045, T-0046 y T-0047 tocan tenant o auth: `security` revisa al final de cada una.

## Fuera de la épica

- Riesgos de la plataforma y la cadena de releases (SEC-15, SEC-16, SEC-18, SEC-19, SEC-21): siguen en E-01 (T-0008a, T-0009, T-0010) y en los pasos manuales de `release-chain.md`.
- SEC-16 (VPS aparte para la plataforma) es una decisión de infraestructura del usuario.
- Activar TLS en el VPS (`deployment-vps.md` §10): lo hace el usuario.

## Preguntas abiertas de la épica

- T-0047: qué roles pueden crear y editar OT, fichajes y dashboard (matriz por endpoint). Decidir con el usuario antes de lanzarla.
- T-0043: Node 22 o 24 LTS (24 tiene soporte más largo; comprobar compatibilidad de `sharp`, Prisma 5 y `web-push`).
