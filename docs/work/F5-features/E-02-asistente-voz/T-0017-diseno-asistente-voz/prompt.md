---
id: T-0017
titulo: Diseñar el asistente de voz
fase: F5-features
tipo: docs
feature: nueva (F-VOICE)
prioridad: P2
estado: preparado
creado: 2026-12-01
epica: E-02
lanzar:
  modelo: opus
  esfuerzo: medium
  modo: plan
  comando: claude --model opus --effort medium --permission-mode plan
agentes: [feature-analyst]
rama: docs/T-0017-diseno-asistente-voz
depende_de: []
---

# T-0017 · Diseñar el asistente de voz

## Cómo lanzarlo

`claude --model opus --effort medium --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0017`.
¿Por qué esta configuración? Feature nueva con ambigüedad de permisos y privacidad: hay que razonar y no se escribe código.

## Objetivo

Que `feature-analyst` evalúe la feature a partir de `docs/work/F5-features/E-02-asistente-voz/brief.md` y deje `spec.md` y un ADR con el diseño, de forma que T-0018 a T-0020 se puedan afinar sin dudas.

## Contexto mínimo (leer solo esto)

- `docs/work/F5-features/E-02-asistente-voz/brief.md` (incluye las decisiones del usuario del 2026-12-01)
- `docs/product/scope.md`, `docs/product/features.md`, `docs/product/roadmap.md` (F5)
- `apps/backend/src/estimations/ai-settings.service.ts`, `providers/ai-estimator.provider.ts` — proveedores de IA y clave cifrada por taller
- `apps/backend/src/time-entries/time-entries.service.ts` (~275-310) — reglas de `startOwn`
- `docs/_generated/api-endpoints.md` §work-order-parts, §work-order-labors, §time-entries — roles actuales
- `docs/architecture/security.md` (SEC-02, SEC-06, SEC-07, SEC-09) y `docs/architecture/deployment-models.md`

## Requisitos / criterios de aceptación

- [ ] `spec.md` con: acciones v1 y su esquema JSON, entidad de borrador (estados, caducidad), flujo de aprobación por rol y con qué permisos se aplica, resolución de matrícula, OT, trabajo y material, y qué se hace sin IA configurada
- [ ] Proveedores de voz a texto (Groq, Gemini, OpenAI, navegador): ajustes por taller, formatos de audio, límites, errores y aviso de privacidad. Refactor propuesto de `AiEstimatorProvider`
- [ ] Matriz de roles por acción (qué hace directamente cada rol y qué requiere aprobación) y cambios de roles necesarios
- [ ] Modelo de amenazas: inyección en el prompt, audio con datos personales, cuota y abuso (SEC-02), HTTPS (SEC-06)
- [ ] ADR con la decisión, y respuestas o recomendaciones para cada pregunta abierta de la épica
- [ ] Partición afinada de T-0018 a T-0020 con criterios y tamaños; ajustar el README de la épica si cambia
- [ ] Changelog: Interno: diseño del asistente de voz

## Fuera de alcance

- Escribir código o migraciones
- Presupuestos, citas y alta de clientes o vehículos por voz
- Resolver HTTPS del taller (solo describir la dependencia)

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Las "Preguntas abiertas de la épica" que el diseño no pueda cerrar por sí solo

## Plan sugerido por agente

1. **feature-analyst**: spec con el contenido anterior y ADR; propone la partición final.

## Verificación

```bash
test -f docs/work/F5-features/E-02-asistente-voz/spec.md
node scripts/docs/generate.mjs --check
```
