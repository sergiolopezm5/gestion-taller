# T-0017 · log

> Lo lee la próxima sesión en lugar del historial de la conversación. Telegráfico.

## 2026-12-01 · iteración 1 · opus/medium, modo plan

**Resultado:** hecho — diseño cerrado (spec, ADR 0005, D-092 a D-103). Sin código.

**Cambios**
- `docs/work/F5-features/E-02-asistente-voz/spec.md` — diseño nuevo (feature-analyst sobre `brief.md`).
- `docs/decisions/0005-asistente-voz.md` — ADR nuevo, aceptado.
- `docs/work/F5-features/E-02-asistente-voz/README.md` — decisiones, preguntas cerradas y partición en T-0018a/b y T-0019a/b (D-101).
- `docs/decisions/LOG.md` — D-092 a D-103; D-088 matizada por D-092 y D-093.
- `docs/work/INDEX.md` — T-0017 hecho; T-0018 y T-0019 sustituidas por T-0018a/b y T-0019a/b (borrador).
- `docs/product/features.md` — fila F-VOICE. `docs/product/roadmap.md` — E-02 en F5.
- `CHANGELOG.md` — línea Interno en "Sin publicar".
- `docs/STATUS.md` — última entrega, siguiente (T-0018a) y bloqueo de deployment-models.

**Decisiones** (origen T-0017, ADR 0005, aprobadas por el usuario 2026-12-01)
- D-092 solo ADMIN aprueba MO y material; sin cambio de roles en endpoints (matiza D-088).
- D-093 crear OT por voz: solo RECEPTIONIST, ADMIN, SUPERADMIN, sin aprobación.
- D-094 Groq Whisper preseleccionado; aviso de privacidad sin aceptación obligatoria.
- D-095 borrador 30 días; el audio no se guarda nunca.
- D-096 venta: básico para todos; `voiceAi` como feature de plan; `license: null` no lo cambia (D-077).
- D-097 el LLM no ve ids ni datos de BD; tokenización de datos personales.
- D-098 un borrador = una OT. D-099 refactor a `src/ai/`. D-100 limitador por usuario y tenant.
- D-101 partición en T-0018a/b y T-0019a/b. D-102 sin HTTPS, solo texto. D-103 detalles (minutos, límites, placeholder).

**Verificación**
- `spec.md` y ADR 0005 existen; `node scripts/docs/generate.mjs --check` tras el cierre (ver resultado en el informe).
- Propuestas de producto aplicadas (features, roadmap, changelog) salvo la nota de F-EST, que espera al refactor (T-0018b).

**Pendiente / riesgos**
- Contradicción sin resolver: `architecture/deployment-models.md` (dedicada sin licencia válida = solo lectura, D-018/D-042) frente a D-077 (`license: null` no cambia nada).
- La app del taller no lee `license.features` (T-0008a).
- `ScheduleModule.forRoot()` no registrado; la purga de caducidad lo necesita (T-0018a).
- `sanitizeForAi` no permite reinyectar: hace falta `tokenizePersonalData` (T-0018b).
- Añadir `voiceAi` al catálogo `FEATURES` obliga a desplegar la plataforma antes que las instancias (T-0018b).
- El micrófono en producción depende de HTTPS (T-0021, D-102).
- F-VOICE figura como `experimental` en `features.md` aunque aún no hay código: revisar al cerrar T-0018a.

**Cierre**
- Modelo y esfuerzo: opus, esfuerzo medium, modo plan. Agente: feature-analyst.
- Cierre documental 2026-12-01. Commit y merge pendientes del OK del usuario.
