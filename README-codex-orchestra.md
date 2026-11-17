# Codex multi-agent starter pack for Gestion Taller

## Included files
- `AGENTS.md`: repository-wide guidance
- `.codex/config.toml`: multi-agent role registration
- `.codex/agents/*.toml`: role-specific config layers
- `.agents/skills/*/SKILL.md`: reusable role-focused skills

## Recommended usage
1. Copy `AGENTS.md` to your repo root.
2. Copy `.codex/config.toml` into the repo (or merge with your existing config).
3. Copy `.codex/agents/` and `.agents/skills/` into the repo.
4. In Codex CLI, enable experimental multi-agent support once and restart:
   - `/experimental` -> enable Multi-agents
5. Then work from the repo root so Codex can discover both `AGENTS.md` and `.agents/skills/`.

## Example orchestration prompt
Implement a new feature using the multi-agent setup.
First spawn the product_owner to close missing business rules and produce acceptance criteria.
Then spawn the solution_architect to define the schema/API plan.
Then spawn backend_engineer and frontend_engineer as needed.
Use ux_ui_designer if the task affects screens or flows.
Finish with qa_release_reviewer and summarize:
- decisions
- changed files
- validation
- risks/follow-ups

## Notes
- Keep AGENTS.md concise; push detailed workflows into skills.
- Add narrower AGENTS.md files deeper in the repo only when a subfolder needs different rules.
- If you keep correcting Codex on the same issue, update AGENTS.md so it persists.
