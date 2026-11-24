# legacy/

Código retirado durante el rediseño de Agenda / Workflow / Taller hoy (nov-2026).
Se conserva aquí porque no estaba versionado en git y no se quería perder.
No se compila ni se usa. Puede borrarse cuando ya no haga falta como referencia.

- `backend/workshop-board/`: antiguo "Taller hoy" (colas de mano de obra por mecánico y día).
  Sustituido por `src/shop-day/` + `src/work-slots/` (vista Hoy del Workflow) y `src/shelves/`.
- `frontend/workshopBoard/`: su interfaz y modo TV. Sustituido por la vista Hoy del Workflow y `/tv/:token`.
- `frontend/calendarIntegrations/icloud-integration-panel.tsx`: panel de sincronización periódica con iCloud.
  Sustituido por el asistente de migración (`calendar-migration-panel.tsx`) en Ajustes → Integraciones.
- `frontend/workflowToday/today-side-lists.tsx`: listas laterales de la primera vista Hoy (Llegadas / En taller con
  menú de estado, estantería y checklist). Sustituidas por `today-board.tsx` + `today-cards.tsx` (rediseño "Recorrido del día").
- `codex-setup/`: configuración multiagente anterior para Codex (`.codex/`, `.agents/skills/`, `AGENTS.md` con 7 roles).
  Sustituida el 2026-11-23 por `.claude/agents/`, `.claude/skills/` y `docs/` (ver `docs/decisions/0001-sistema-multiagente.md`).
