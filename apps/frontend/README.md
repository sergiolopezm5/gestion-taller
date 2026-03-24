# Gestion Taller Frontend MVP

Frontend MVP conectado al backend NestJS mediante `VITE_API_BASE_URL`.

## Requisitos

- Node 20+
- pnpm 10+

## Variables de entorno

Crear `.env` usando `.env.example`:

```bash
VITE_API_BASE_URL=http://localhost:3000
```

Valores habituales:

- Mismo PC en desarrollo: `http://localhost:3000`
- Acceso desde movil u otro dispositivo en la LAN: `http://IP_DEL_PC:3000`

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

En Docker, esta variable se inyecta en build-time. Si cambias `VITE_API_BASE_URL`, debes reconstruir el frontend:

```bash
VITE_API_BASE_URL=http://192.168.x.y:3000 docker compose up --build
```

Ejemplo de acceso desde movil:

```bash
http://192.168.x.y:8080
```
