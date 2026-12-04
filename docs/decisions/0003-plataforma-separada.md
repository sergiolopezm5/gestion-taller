# 0003 · La plataforma de gestión de clientes es una aplicación separada de la app del taller

**Fecha:** 2026-11-24 · **Estado:** aceptada. Los mecanismos de comunicación, licencias y actualización se decidieron en el [ADR 0004](0004-plataforma-contrato-licencias-actualizaciones.md) (T-0003).

## Contexto
El proveedor necesita un panel privado, solo para él y el equipo de desarrollo, desde el que registrar, configurar, suspender (denegar) y actualizar a **todos** los clientes, tanto los talleres del SaaS como las instalaciones dedicadas. Hoy ese papel lo hace a medias el rol SUPERADMIN dentro de la propia app (`/admin/*`), y cualquier usuario que se registra lo obtiene (SEC-01).

## Decisión
1. **Dos productos, un repositorio.**
   - La **app del taller** (`apps/backend` + `apps/frontend`, BD multi-tenant) es lo que usan los talleres.
   - La **plataforma** (carpetas propuestas `apps/platform-api` y `apps/platform-web`; el nombre definitivo se fija en la épica) es el panel del proveedor.
   - Mismo repo para compartir flujo, docs y versiones. Se despliegan por separado: la plataforma va en su propio dominio y **nunca se instala en casa de un cliente**.
   - No se usa el nombre `dashboard`, para no confundirlo con el módulo `dashboard` de la app (que pasa a llamarse "Inicio").
2. **Identidades separadas.** La BD de la plataforma tiene sus propios usuarios (proveedor y equipo de desarrollo). La BD de los talleres no contiene usuarios de plataforma.
3. **SUPERADMIN es el usuario principal de cada taller.**
   - Se crea con el tenant y es el dueño del taller.
   - Todos sus poderes están limitados a su tenant.
   - Ningún rol de la app del taller ve ni modifica otros tenants.
4. **La plataforma gestiona instancias, no solo tenants.**
   - El SaaS es una instancia con muchos talleres; cada instalación dedicada es otra instancia.
   - Desde la plataforma se da de alta, se configura (features y plan), se suspende y se actualiza cualquiera de ellas.
5. **Actualizaciones a partir de las releases.** Un tag en `main` publica una versión: imágenes versionadas y notas sacadas de `CHANGELOG.md`.
   - La plataforma conoce las versiones disponibles y decide cuál ofrece a cada instancia.
   - En la app del taller, el SUPERADMIN tiene una vista de actualizaciones con las novedades, desde la que aplica la nueva versión. En el SaaS la aplica el proveedor.

## Consecuencias
- (+) Cerrar SEC-01 resulta sencillo: el acceso de plataforma desaparece de la app del taller.
- (+) La plataforma puede evolucionar (pagos, autorregistro web) sin tocar la seguridad de la app del taller.
- (−) Un segundo backend, un segundo frontend y otra BD que mantener y desplegar.
- (−) Hace falta un contrato estable entre la plataforma y las instancias, versionado y compatible hacia atrás, porque las instalaciones dedicadas pueden ir varias versiones por detrás.
- (−) Hasta que exista la plataforma, el alta de talleres y la activación de features se hacen con scripts (T-0001).

## A decidir en la épica de la plataforma (ADR propio)

> **Decidido** en el [ADR 0004](0004-plataforma-contrato-licencias-actualizaciones.md): comunicación *pull* con estado deseado firmado (§1), solo lectura a los 30 días sin contacto (§6), contenedor `updater` en el host (§3) y seguridad y auditoría (§5). Se deja el texto original como contexto.
- **Comunicación.** Propuesta inicial: la instancia inicia siempre la conexión (*pull*): se registra con una clave de instancia, envía su versión y estado, y recibe su "estado deseado" (tenants, features, suspensión, versión objetivo). Motivos: no abre puertos, funciona con instalaciones en LAN detrás de NAT y sirve igual para el SaaS y para las dedicadas.
- **Sin conexión.** Si la plataforma no responde, la instancia sigue funcionando con el último estado conocido (¿periodo de gracia?). Hay que respetar los principios de `architecture/deployment-models.md`.
- **Quién ejecuta la actualización.** Un contenedor no puede reemplazarse a sí mismo: hace falta un actualizador en el host, que haga copia de seguridad, descargue la imagen, aplique `migrate deploy` y pueda volver atrás.
- **Seguridad.** Autenticación de las instancias, firma de las actualizaciones y auditoría de las acciones del proveedor.

## Alternativas descartadas
- **Panel dentro de la app del taller** (rol `PLATFORM_ADMIN` o flag `isPlatformAdmin` en la BD multi-tenant). Mezcla identidades, el panel llegaría a las instalaciones dedicadas y no sirve para gestionar instancias que no comparten BD.
- **Repositorio separado.** Duplica flujo y docs, y el contrato entre plataforma e instancia se desincronizaría. Si hiciera falta separarlo más adelante, cada app ya se despliega de forma independiente.
