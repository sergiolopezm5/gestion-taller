# T-0003 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico. Máx. ~40 líneas por iteración.

## 2026-11-25 · iteración 1 · opus-5.5/high (modo plan)

**Resultado:** hecho — spec de E-01 y ADR 0004 aceptado; revisión de `security` con hallazgos incorporados. Cierre 2026-11-26.

**Cambios**
- `docs/work/F4-lanzamiento/E-01-plataforma/spec.md` — nuevo: modelo de datos, estados, roles OWNER/SUPPORT, pantallas, CU1–CU12, partición a/b, decisiones D-020…D-046
- `docs/decisions/0004-plataforma-contrato-licencias-actualizaciones.md` — nuevo, aceptado: contrato, licencias, updater, releases, seguridad
- `docs/architecture/security.md` — SEC-15…SEC-21 (diseño ADR 0004)
- `docs/decisions/0003-plataforma-separada.md` — enlace al ADR 0004
- `docs/architecture/deployment-models.md` — preguntas resueltas; filas Actualizaciones y Licencia
- `docs/product/features.md` — F-PLATFORM diseñado
- `docs/work/F4-lanzamiento/E-01-plataforma/README.md` — decisiones, preguntas resueltas, partición a/b
- `docs/decisions/LOG.md` — D-020…D-046; D-017 marcada como precisada por D-022
- `CHANGELOG.md` — Sin publicar / Interno
- `docs/work/INDEX.md`, `docs/STATUS.md`, `prompt.md` de T-0003 — estado

**Decisiones**
- D-020…D-046 — detalle en `decisions/LOG.md`; arquitectura del contrato y licencias en ADR 0004
- D-035 (exportación de talleres dados de baja por volcado SQL) — decisión del orquestador, **no confirmada por el usuario**
- D-022 precisa D-017 (plazo y ventana para dedicadas)

**Revisión de seguridad** (`security`, solo lectura): APTO CON CAMBIOS. 7 P1, 12 P2, 4 P3; todos incorporados. El orquestador añadió los P3 20, 21 y 23 a la partición.

**Verificación**
- `node scripts/docs/generate.mjs --check` ✅ "docs/_generated al día"
- `git status`: solo ficheros de `docs/` y `CHANGELOG.md`

**Pendiente / riesgos**
- T-0004…T-0010 siguen en `borrador`: se afinan con `/nuevo-prompt` antes de lanzar cada una. Los IDs de las divisiones a/b de T-0006, T-0008 y T-0009 se asignan entonces.
- Tarea fuera de E-01 por crear en F4: mudar la plataforma a un VPS aparte y rotar su clave antes de lanzar a clientes (SEC-16, D-028).
- Cada release necesita aprobación manual en el Environment `release` de GitHub (D-037).
- D-035 sin confirmar: validar con el usuario antes de lanzar la tarea de baja de talleres.
