# Arquitectura · visión general

```
Navegador ──► nginx (proxy, :80) ──► /api/* ──► backend NestJS (:3000) ──► PostgreSQL
                                 └─► /*     ──► frontend estático (Vite build)
TV (/tv/:token) ── pública ──► GET /api/display/:token/today
Salidas: iCloud CalDAV (import), proveedores IA (Gemini/OpenAI-compatible), APIs de matrícula
```

| Capa | Stack | Doc |
|---|---|---|
| Backend | NestJS 10, Prisma 5, PostgreSQL, JWT | `backend.md` |
| Frontend | React 19, Vite 7, TanStack Query 5, Tailwind 3 + Radix | `frontend.md`, `design-system.md` |
| Infra | Docker Compose, nginx, VPS Arsys, despliegue por tags | `../deployment-vps.md` |
| Modelos de despliegue | SaaS multi-tenant + instancias dedicadas | `deployment-models.md` |
| Calidad | Jest (back), sin tests front, CI solo para publicar releases | `testing.md` |
| Seguridad | multi-tenant por convención, JWT 1d | `security.md` |

- Monorepo pnpm **sin `package.json` raíz**: cada app se instala y ejecuta en su carpeta.
- Sin prefijo global en la API; en producción nginx añade `/api`.
- Entornos: local (`docker-compose.yml`: Postgres 5432, back 3000, front 8080) · producción (`docker-compose.prod.yml` + `.env.prod` solo en servidor).
- **Plataforma** (planificada, ADR 0003): `apps/platform-api` + `apps/platform-web`, con su BD, sus usuarios y su dominio. Gestiona y actualiza las instancias. No comparte BD con la app del taller.
- `legacy/`: código retirado, no compila, solo referencia.
- Documentación derivada: `scripts/docs/generate.mjs` → `docs/_generated/`.
