---
id: T-0018b
titulo: Backend del asistente de voz: IA, voz a texto y plan
fase: F5-features
tipo: feature
feature: F-VOICE
prioridad: P2
estado: borrador
creado: 2026-12-01
epica: E-02
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa]
rama: feat/T-0018b-backend-asistente-ia
depende_de: [T-0018a]
---

# T-0018b · Backend del asistente de voz: IA, voz a texto y plan

> **Borrador**: se afina con `/nuevo-prompt T-0018b` cuando T-0018a esté hecha (los nombres de ficheros y servicios salen de su código). El diseño completo está en `spec.md` §T-0018b.

## Objetivo

Añadir al módulo `assistant` la IA: refactor `src/ai/` (`LlmProvider` y `SpeechToTextProvider`), STT Groq, OpenAI y Gemini con `multipart`, `tokenizePersonalData`, interpretación de `ADD_LABOR`, `ADD_MATERIAL` y `CREATE_WORK_ORDER`, aprobación con la identidad del ADMIN, `redictate`, gating por `voiceAiAllowed`, `POST /assistant/settings/test`, **spike de Groq con las 30 frases** y `voiceAi` en el catálogo de la plataforma.

## Notas

- Entrada: `spec.md` y ADR 0005. F-EST no cambia de comportamiento (sus tests, en verde sin tocar expectativas)
- `voiceAi` en la plataforma es aditivo: la plataforma se despliega antes que las instancias que lo informen
- Changelog: Interno: IA y voz a texto del asistente de voz
