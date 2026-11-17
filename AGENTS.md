# Gestion Taller – Codex Agent Guidelines

## Project Overview

Professional SaaS for automotive workshop management.

Architecture:

Monorepo (pnpm)

apps/backend → NestJS + Prisma + PostgreSQL  
apps/frontend → React 19 + Vite + Typescript + Tailwind + shadcn/ui

Core principles:

- Multi-tenant architecture
- tenantId enforced in all database queries
- Modular backend architecture
- Feature-based frontend structure

---

# Development Philosophy

Agents must always prioritize:

1. Correct architecture
2. Multi-tenant safety
3. Maintainability
4. Clear separation of responsibilities

Never implement quick hacks that break architecture.

---

# Mandatory Workflow

Before writing any code:

1. Analyze the task
2. If requirements are unclear → ask the user
3. Use **Plan Mode** to outline implementation
4. Only after approval proceed to coding

---

# Architecture Rules

Backend:

- NestJS modules per domain
- Prisma ORM
- PostgreSQL database
- Tenant-safe queries mandatory

Frontend:

- React 19
- TanStack Query for server state
- shadcn/ui components
- Tailwind styling
- Feature based structure

---

# Code Quality

All agents must:

- avoid duplication
- follow existing code patterns
- maintain naming consistency
- keep files modular

---

# Testing Requirements

Before finishing any task:

- validate multi-tenant safety
- verify endpoints
- ensure UI flows work
- check edge cases

QA agent is responsible for final validation.

---

# When to Ask Questions

Agents must ask questions when:

- business rules are missing
- architecture could be affected
- multiple valid implementations exist

Never assume business logic.

---

# Documentation

When implementing features:

- explain architecture decisions
- describe database changes
- list API endpoints
- describe UI changes

---

# Multi-Agent Workflow

The orchestrator coordinates agents in this order:

1. Product Owner
2. Solution Architect
3. UX/UI Designer
4. Backend Engineer
5. Frontend Engineer
6. QA / Release

Agents should not perform tasks outside their responsibility.