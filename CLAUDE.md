# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### Backend (`apps/backend`)
```bash
pnpm start:dev                    # dev server with hot reload (port 3000)
pnpm build                        # compile TypeScript via nest build
pnpm lint                         # ESLint with auto-fix
pnpm test                         # Jest unit tests
pnpm test:watch                   # Jest in watch mode
pnpm test:e2e                     # end-to-end tests
pnpm exec prisma migrate deploy   # apply pending migrations
pnpm exec prisma generate         # regenerate Prisma client after schema changes
pnpm exec prisma db seed          # seed DB (creates admin@taller.com / admin123)
pnpm exec prisma studio           # Prisma GUI browser
```

### Frontend (`apps/frontend`)
```bash
pnpm dev        # Vite dev server (port 5173)
pnpm build      # TypeScript check + Vite build
pnpm lint       # ESLint
pnpm preview    # preview production build
```

### Full Stack
```bash
docker-compose up   # PostgreSQL (5432) + Backend (3000) + Frontend/Nginx (8080)
```

### Environment
- Backend: `.env` with `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`
- Frontend: `.env` with `VITE_API_BASE_URL=http://localhost:3000`

---

## Architecture

### Monorepo
pnpm monorepo — `apps/backend` (NestJS API) and `apps/frontend` (React SPA). No shared packages between them.

### Multi-Tenancy — Critical Constraint
Every entity belongs to a `Tenant`. **Every Prisma query must filter by `tenantId`**. The `tenantId` comes from the JWT and is extracted in controllers via the `@TenantId()` custom decorator. Never write a service query without the `tenantId` where clause.

### Backend (NestJS + Prisma + PostgreSQL)

**Module pattern:** each domain has `*.module.ts`, `*.controller.ts`, `*.service.ts`, and `dto/`. `PrismaService` is a global singleton injected where needed.

**Auth:** `POST /auth/login` returns a JWT `{ sub, tenantId, role }`. All protected routes apply three guards: `JwtAuthGuard` (token validation), `TenantGuard` (extracts `tenantId` for injection), `RolesGuard` (ADMIN vs MECHANIC via `@Roles()` decorator).

**Domain modules:** auth, me, users, tenants, customers, vehicles, work-orders, work-tasks, work-order-parts, work-order-services, materials, inventory, suppliers, purchase-requests, purchase-orders, goods-receipts, supplier-invoices, supplier-returns, supplier-rectification-invoices, inspections, service-templates, schedule, appointments, settings.

### Frontend (React 19 + Vite + TanStack Query)

**Feature-based structure:** `src/features/<domain>/` contains `api/`, `components/`, `model/`, `pages/`. Shared infrastructure is in `src/shared/`.

**Data fetching:** API functions in `features/<domain>/api/` call `httpRequest()` from `shared/api/http-client.ts`, which auto-attaches the JWT Bearer token. TanStack Query wraps all calls; centralized cache keys are in `shared/api/query-keys.ts`. Default `staleTime` is 20 seconds.

**Auth state:** Zustand store at `features/auth/model/auth-store.tsx`. Reads JWT from localStorage (key: `gestion_taller_token`), validates against `GET /me` on mount.

**Routing:** `src/app/router.tsx`. `RequireAuth` wraps all private routes; `RequireAdmin` wraps `/schedule` and `/settings`. `/work-orders` redirects to `/workflow`.

**UI components:** shadcn/ui pattern — Radix UI primitives + Tailwind in `src/components/ui/`. App-specific shared components (sidebar, topbar, kanban, states, modals) are in `src/shared/ui/`.

**Styling:** Tailwind CSS with HSL CSS variable tokens defined in `src/index.css`. Use semantic tokens (`text-foreground`, `bg-muted`, `border`, etc.) not raw Tailwind palette colors (avoid `text-slate-700`, `bg-slate-100`, etc.). Component variants via CVA (`class-variance-authority`).

### Domain Model (center of gravity)
A `WorkOrder` links a `Customer` + `Vehicle`. It contains `WorkTask`s (subtasks with timers), `WorkOrderParts` (inventory allocations), `WorkOrderServices` (from service templates), and `WorkOrderInspection`s. Work orders drive a procurement chain: `PurchaseRequest` → `PurchaseOrder` → `GoodsReceipt` → `SupplierInvoice`.

The Workflow feature (`/workflow`) is a Kanban board built on `dnd-kit` with columns stored in the database and per-user UI preferences persisted to the backend.
