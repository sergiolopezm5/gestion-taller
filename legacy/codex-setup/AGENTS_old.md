# Gestion Taller — Project Instructions for Codex

## Goal
Build a modular, multi-tenant SaaS for small/medium auto repair shops (taller mecánico). Must support:
- Cloud SaaS (subscription) and Local install (Docker) with same codebase
- Web app responsive (desktop + mobile); later PWA
- Modular features (enable/disable per customer/tenant) without exposing unlicensed modules

## Current repo structure (monorepo)
- apps/backend: NestJS 10 + Prisma 5 + PostgreSQL
- apps/frontend: React 19 + Vite + TypeScript
- docker-compose.yml: postgres + backend + frontend

## Backend status (already implemented)
- Auth JWT: /auth/register, /auth/login, /me
- Multi-tenant: tenantId derived from JWT; every query must be tenant-scoped
- Roles: ADMIN, MECHANIC
- Entities implemented: Tenant, User, Customer, Vehicle, WorkOrder, WorkTask
- Time tracking: PATCH /work-tasks/:id/start and /work-tasks/:id/stop
  - stop does NOT set status DONE automatically

## Frontend MVP scope (now)
Implement a functional MVP UI connected to the real backend:
1) Login
2) Basic dashboard
3) Customers list + create
4) Vehicles list + create
5) Work orders list + create
6) Work order detail
7) Tasks list/create inside work order
8) Start/Stop time tracking from UI

## Frontend tech decisions
- React 19 + TypeScript + Vite
- Tailwind 3 + shadcn/ui
- React Router
- TanStack Query for data fetching + caching
- Feature-based folder structure (domain-driven):
  - features/auth
  - features/customers
  - features/vehicles
  - features/workOrders
  - features/workTasks
  - shared/ui, shared/lib, shared/api
Avoid “components/” dumping ground.

## Working agreements (VERY IMPORTANT)
- Do not assume product decisions. Ask before changing structure or behavior.
- Work in small milestones:
  - Goal
  - Files to create/change
  - Minimal code
  - Validation steps (how to test)
- If adding dependencies, specify versions and why.
- Prefer pnpm for installs. Keep changes consistent with existing patterns.

## Runtime assumptions
- Backend base URL: http://localhost:3000
- Use Authorization: Bearer <token> for authenticated calls
- Keep env/config centralized (e.g., VITE_API_BASE_URL)

## Definition of “MVP done”
- A user can log in and manage customers/vehicles/work orders/tasks
- A mechanic can start/stop a task timer
- All operations remain tenant-safe (no cross-tenant access)
