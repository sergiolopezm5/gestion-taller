---
id: T-0003
titulo: Diseñar la plataforma de gestión de clientes, licencias y actualizaciones
fase: F4-lanzamiento
tipo: docs
feature: F-PLATFORM
prioridad: P1
estado: preparado
creado: 2026-11-25
epica: E-01
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [feature-analyst, security]
rama: docs/T-0003-diseno-plataforma
depende_de: []
---

# T-0003 · Diseñar la plataforma de gestión de clientes, licencias y actualizaciones

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0003`.
¿Por qué esta configuración? Arquitectura y seguridad con ambigüedad: es la base de las siete tareas siguientes. No escribe código.

## Objetivo

Dejar escritos el **spec de la épica** (`docs/work/F4-lanzamiento/E-01-plataforma/spec.md`) y el **ADR 0004**, con todo lo necesario para afinar T-0004 a T-0010. Sin código de producción.

## Contexto mínimo (leer solo esto)

- `docs/decisions/0003-plataforma-separada.md` — decisión base y lista "A decidir en la épica"
- `docs/architecture/deployment-models.md` — principios 1–9 y preguntas abiertas
- `docs/work/F4-lanzamiento/E-01-plataforma/README.md` — decisiones de partida y preguntas abiertas
- `docs/architecture/security.md` — riesgos (SEC-05 JWT, SEC-06 TLS, SEC-08 claves)
- `docs/architecture/deployment-vps.md` y `scripts/production/` — despliegue actual por tags (build en el servidor) y backup/rollback
- `docker-compose.prod.yml` — qué habrá que volver imágenes versionadas
- `apps/backend/prisma/scripts/create-tenant.ts` y `set-tenant-features.ts` — lo que la plataforma sustituye
- `apps/backend/prisma/schema.prisma:17` (Tenant) y `:555` (TenantSettings) — dónde viven features hoy

## Requisitos / criterios de aceptación

- [ ] `spec.md` de la épica con: modelo de datos de la plataforma (Cliente, Instancia, Tenant gestionado, Plan, Licencia, Release, Despliegue, Usuario del equipo, Auditoría), pantallas, roles del equipo y casos de uso
- [ ] ADR 0004 con decisión y alternativas descartadas de cada punto:
  - **Contrato plataforma↔instancia** versionado y compatible hacia atrás: registro con clave de instancia, *heartbeat*, "estado deseado" (tenants, features, límites, suspensión, versión objetivo); qué datos envía la instancia (versión, estado, contadores para límites) y cuáles nunca
  - **Licencias**: plan → features, sobrescritura por cliente, límites (usuarios, tenants), caducidad, renovación, periodo de gracia y modo solo lectura sin contacto; cómo se aplican en SaaS y en dedicada
  - **Actualizador**: contenedor `updater` en el host (Docker Compose), orden recibido por la plataforma, backup, `migrate deploy`, vuelta atrás, comprobaciones de salud, qué permisos necesita (docker.sock) y cómo se limita
  - **Releases**: tag en `main` → imágenes versionadas en un registro, notas desde `CHANGELOG.md`, compatibilidad de migraciones entre versiones, versiones soportadas (N-2)
  - **Seguridad**: autenticación de instancias (clave por instancia, rotación), firma de releases/órdenes, 2FA y auditoría del equipo, TLS, protección de la clave de la plataforma
  - **Offline/gracia** y **borrado** de clientes (lógico o físico, retención)
  - **Nombres definitivos** de las carpetas (`apps/platform-api`, `apps/platform-web`) y stack (misma pila que la app del taller, salvo que se justifique)
- [ ] Partición revisada: cada T-0004…T-0010 con entrega verificable y riesgos; propone dividir T-0006 si procede
- [ ] Preguntas abiertas de la épica y de `deployment-models.md` resueltas con el usuario (en este chat, con opciones) o dejadas como decisión explícita
- [ ] Revisión del diseño por `security` (solo lectura) con sus hallazgos incorporados
- [ ] Docs: `docs/product/features.md` (fila F-PLATFORM), `docs/architecture/deployment-models.md` (preguntas cerradas), ADR 0003 con enlace al 0004, README de la épica actualizado
- [ ] Changelog: "Interno: diseño de la plataforma de gestión y de las actualizaciones (ADR 0004)"

## Fuera de alcance

- Cualquier código de producción, migraciones o Docker
- Facturación, pagos y portal de clientes (F5)
- Instalador de dedicadas (F4.3)

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Las de "Preguntas abiertas de la épica" (README de E-01): instalador, periodo de gracia, versiones soportadas, registro y firma, datos enviados, borrado

## Plan sugerido por agente

1. **feature-analyst**: `spec.md` + borrador del ADR 0004, preguntando al usuario lo abierto
2. **security** (solo lectura): revisa el diseño y devuelve hallazgos
3. **feature-analyst**: incorpora hallazgos, afina la partición y deja el ADR en "aceptada"

## Verificación

```bash
node scripts/docs/generate.mjs --check
ls docs/decisions/0004-*.md docs/work/F4-lanzamiento/E-01-plataforma/spec.md
git status --short   # solo ficheros de docs/
```
