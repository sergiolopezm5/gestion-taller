# Registro de decisiones

Toda decisión que condiciona trabajo futuro (producto, diseño, arquitectura, seguridad, operativa o gestión) queda aquí: **qué, cuándo, por qué y dónde se tomó**. Una línea por decisión, la más reciente arriba. Si es arquitectónica o difícil de revertir, además lleva un ADR (`NNNN-slug.md`).

- **Quién escribe.** La skill `/nuevo-prompt` anota lo que se decide al planificar. Al cerrar una tarea, `docs-keeper` anota lo que se decidió durante ella. A mano, cualquier decisión tomada fuera de una tarea.
- **No se borra.** Si una decisión cambia, se añade otra línea y en la antigua se escribe "sustituida por D-NNN".
- Áreas: `producto` · `diseño` · `arquitectura` · `seguridad` · `operativa` · `gestión`.

| ID | Fecha | Área | Decisión | Por qué | Origen | ADR |
|---|---|---|---|---|---|---|
| D-184 | 2026-12-04 | arquitectura | El front del taller prueba su servidor estático (`server.cjs`) con **`node:test`** (`pnpm test` = `node --test server.test.cjs`), sin añadir Vitest | Hotfix sobre `main`: sin dependencias nuevas ni cambios en `pnpm-lock.yaml`. Si llegan tests de UI al front del taller, su runner se decide aparte | T-0011 | — |
| D-015 | 2026-11-25 | seguridad | Para la clave de RapidAPI expuesta en git (SEC-13) se **rota la clave y no se reescribe el historial** | El repo es privado: con la clave anulada el historial no es un riesgo, y reescribirlo rompería los tags y el clon del VPS | T-0002 | — |
| D-014 | 2026-11-25 | seguridad | `POST /auth/register` responde **404** salvo `ALLOW_PUBLIC_SIGNUP=true` (solo desarrollo), mediante un guard que corre antes del ValidationPipe. Las altas de taller en producción se hacen con `pnpm tenant:create` (transacción, contraseña generada o pedida por TTY, nunca por argumento) | 404 no revela la ruta; el autorregistro futuro llegará por la plataforma | T-0001 | 0003 |
| D-013 | 2026-11-25 | seguridad | Se **elimina `/admin/*`** de la app del taller en lugar de protegerlo con un token de máquina. Las features por tenant se cambian por script (`pnpm tenant:features`) hasta F-PLATFORM | El contrato plataforma↔instancia se diseña en la épica de la plataforma; mantener un endpoint entre tenants en la app es superficie de ataque sin uso | T-0001 | 0003 |
| D-012 | 2026-11-24 | gestión | `/nuevo-prompt` divide una petición grande o con varias partes relacionadas en una **épica** (`E-NN`) con varias tareas ordenadas | Las fases grandes (plataforma, actualizaciones) no caben en una conversación | planificación | — |
| D-011 | 2026-11-24 | gestión | `/ejecutar` termina preguntando si la tarea está lista. Con el OK del usuario la cierra: log, docs, commit y merge, sin necesidad de `/cerrar-tarea` | Menos pasos manuales. La aprobación explícita sustituye a las confirmaciones sueltas | planificación | — |
| D-010 | 2026-11-24 | gestión | Registro de decisiones (este fichero) y `CHANGELOG.md` con fechas, como base de las novedades de cada versión | Saber siempre qué se decidió y por qué, y poder redactar las notas de versión sin reconstruirlas | planificación | — |
| D-009 | 2026-11-24 | arquitectura | La **plataforma** es una aplicación aparte en el mismo repo, con su propia BD, sus usuarios y su dominio. Gestiona los clientes SaaS y los dedicados: alta, configuración, suspensión y actualizaciones | Separa la identidad del proveedor de la de los talleres y no se distribuye a los clientes | planificación | 0003 |
| D-008 | 2026-11-24 | seguridad | **SUPERADMIN** = usuario principal de cada taller, creado con el tenant y limitado a él. No hay usuarios de plataforma en la BD de los talleres | Cierra SEC-01 de raíz | planificación | 0003 |
| D-007 | 2026-11-24 | arquitectura | Un mismo código e imagen para SaaS y para instancias dedicadas; las diferencias van por configuración y flags | Evitar forks por cliente | planificación | 0002 |
| D-006 | 2026-11-24 | gestión | Ramas: `main` solo para releases con tag, `dev` para integrar, y una rama por tarea. Los hotfix salen de `main` | Las instalaciones dedicadas fijan versiones; `main` tiene que poder publicarse siempre | planificación | — |
| D-005 | 2026-11-24 | diseño | Sistema de **toasts** para las confirmaciones y los errores | Feedback coherente en toda la app | planificación | — |
| D-004 | 2026-11-24 | diseño | "Dashboard" → **Inicio**, "Workflow" → **Tablero**, "Ticajes" → **Fichajes** | Interfaz en español y con una sola palabra | planificación | — |
| D-003 | 2026-11-24 | producto | El alta de talleres la hace el proveedor a mano (script; más adelante, desde la plataforma). El autorregistro público queda desactivado. En el futuro: web pública y pagos | Hoy, cualquiera puede registrarse en producción (SEC-01) | planificación | — |
| D-002 | 2026-11-23 | gestión | Sistema multiagente: docs como fuente, prompts por tarea, la sesión principal como orquestador | Ahorro de tokens y trazabilidad | T-0000 | 0001 |
| D-001 | 2026-11-23 | gestión | El código retirado se conserva en `legacy/`, que no compila | Tenerlo como referencia sin que estorbe | T-0000 | — |
