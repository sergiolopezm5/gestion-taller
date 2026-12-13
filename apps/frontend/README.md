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

### Probar la PWA en local (origen único)

El manifiesto y los iconos del taller cuelgan de `/api/public/pwa/...` en el mismo origen que la app. En
desarrollo el front llama a otro origen (`localhost:3000`), así que para probar la instalación usa el proxy de
Vite (`/api` → `http://localhost:3000`, quitando el prefijo):

```bash
VITE_API_BASE_URL=/api pnpm dev
```

En este modo el navegador ve la API en `/api/auth/*`: arranca el backend con `SESSION_COOKIE_PATH=/api/auth`, o la
cookie de la sesión no viajará y tendrás que volver a entrar en cada recarga (T-0064).

Instalar y el service worker exigen un contexto seguro (https o `localhost`). El service worker solo se registra
en la build de producción (`pnpm build && pnpm preview`, que no lleva proxy: para probarlo de verdad usa el stack de Docker).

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
