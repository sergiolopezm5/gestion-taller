# Flujo de ramas y releases

```
main   ──●────────────────●──────────●───►  solo releases (tags vX.Y.Z) y hotfixes
          \              / \        /
dev        ●──●──●──●───●───●──●──●───────►  integración: siempre compila y pasa los tests
              \  /   \ /       \ /
feat/T-0007    ●      ●  fix/T-0009 …        una rama por tarea, sale de dev y vuelve a dev
hotfix/T-0001 ───────────────(main)──► main + dev
```

| Rama | Sale de | Vuelve a | Quién la crea | Regla |
|---|---|---|---|---|
| `main` | — | — | — | Solo merges de `dev` (release) o de `hotfix/*`. Cada merge lleva un tag. Es lo que se despliega |
| `dev` | `main` | `main` | — | Integración. No se commitea directamente (salvo docs menores) |
| `feat/T-NNNN-slug` | `dev` | `dev` | `/ejecutar` | Features, UI y refactors |
| `fix/T-NNNN-slug` | `dev` | `dev` | `/ejecutar` | Bugs no urgentes |
| `hotfix/T-NNNN-slug` | `main` | `main` **y** `dev` | `/ejecutar` | Bug o seguridad que afecta a producción. Release de patch |
| `docs/T-NNNN-slug`, `chore/…` | `dev` | `dev` | `/ejecutar` | Sin cambios de runtime |

## Reglas

- **Una tarea, una rama, con el ID en el nombre.** Los commits mencionan `T-NNNN`. Mensajes convencionales en español (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`).
- **Merge a `dev` con `--no-ff`** al cerrar la tarea, cuando apruebas la tarea al final de `/ejecutar`. Antes del merge: lint, build y tests en verde en la rama.
- **Release**: `/release-check` sobre `dev` → si es APTO, merge `dev` → `main` (`--no-ff`), tag `vX.Y.Z` en `main` y despliegue (`deployment-vps.md`).
- **Hotfix**: rama desde `main` → merge a `main` + tag de patch (`vX.Y.Z+1`) → merge también a `dev` para no perderlo.
- **Versionado semántico**: MAJOR rompe la instalación o los datos (migración no automática), MINOR añade funcionalidad, PATCH corrige.
- **Los agentes nunca hacen push.** Merge a `main` y tags: solo en un hotfix que hayas aprobado al cierre (la aprobación indica el tag), o en una release que hagas tú o confirmes tras `/release-check`.
- Las ramas se borran tras el merge. Una rama que vive más de ~1 semana se rebasa o se mergea `dev` en ella.
- **Tareas en paralelo**: cada una en su worktree (`git worktree add ../gt-T-0007 feat/T-0007-slug`) y en su propia conversación, para que no se pisen.

## Por qué `dev` y no solo `main` + ramas

Hay instalaciones de clientes con versiones fijas (`deployment-models.md`). `main` tiene que ser siempre una versión publicable y etiquetada. `dev` permite juntar varias tareas y probarlas antes de cortar una release.
