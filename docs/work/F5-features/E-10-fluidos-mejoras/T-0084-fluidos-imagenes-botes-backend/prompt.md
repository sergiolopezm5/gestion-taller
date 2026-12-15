---
id: T-0084
titulo: Fluidos, imágenes de botes (backend)
fase: F5-features
tipo: feature
feature: F-FLUIDS
prioridad: P2
estado: borrador
creado: 2026-12-15
epica: E-10
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [backend, qa, security]
rama: feat/T-0084-fluidos-imagenes-botes-backend
depende_de: [T-0081]
---

# T-0084 · Fluidos, imágenes de botes (backend)

> Borrador: se afina con `/nuevo-prompt T-0084` cuando terminen T-0081, con su contrato real.

## Objetivo

Guardar la imagen de cada bote de aceite de motor una sola vez para toda la instancia (todos los talleres del SaaS), con clave fuente + id de producto, sin cruzar fuentes por nombre (D-452). Sin `tenantId`: excepción razonada a la regla de tenant, solo datos públicos de catálogo. Descarga bajo demanda en el servidor desde dominios permitidos por entorno (Castrol y TotalEnergies con la `imageUrl` del perfil guardado; IADA leyendo `og:image` de la página `https://www.iada.es/product/<slug>/`, comprobado el 2026-12-15), sin redirecciones, con tope de tamaño y de tipo, reducida y convertida con `sharp` como el logo (E-04), guardada en BD y servida por un endpoint autenticado y con caché. El cliente nunca manda URLs: pide por fuente + id y el servidor comprueba que ese producto está en un perfil guardado de su taller. Seguridad revisa al final (SSRF, tamaño, tipos, DoS).

## Contexto mínimo

- `docs/work/F5-features/E-10-fluidos-mejoras/README.md` y los `log.md` de las tareas de las que depende.

## Condiciones heredadas de T-0081 (revisión de `security`, 2026-12-15)

- `imageUrl` del perfil se valida solo en forma (https, ≤ 300, sin credenciales ni `()`;`), **no en host**: antes de descargar, lista de dominios permitidos por entorno, resolver el DNS y bloquear IP privadas, de loopback y link-local, y `redirect:'error'`.
- El front nunca pinta `imageUrl` directamente (ni en `<img src>` ni en CSS): solo la ruta del endpoint autenticado de esta tarea.

## Verificación

```bash
cd apps/backend && pnpm lint && pnpm build && pnpm test
```
