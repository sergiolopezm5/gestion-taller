# Gestion Taller Frontend MVP

Frontend MVP conectado al backend NestJS en `http://localhost:3000`.

## Requisitos

- Node 20+
- pnpm 10+

## Variables de entorno

Crear `.env` usando `.env.example`:

```bash
VITE_API_BASE_URL=http://localhost:3000
```

## Scripts

```bash
pnpm dev
pnpm build
pnpm lint
```

## Flujo MVP implementado

- Login con JWT (`/auth/login`) y sesión persistida en `localStorage`
- Dashboard básico con KPIs
- Customers: listar + crear
- Vehicles: listar + crear + filtro por customer
- Work Orders: listar + crear + actualizar estado
- Work Order detail: ver OT + listar/crear tasks
- Work Tasks: actualizar estado + start/stop timer
- Autoasignación de task al usuario logueado al crear

## Nota de entorno

Si backend corre en otro host/puerto, ajustar `VITE_API_BASE_URL`.
