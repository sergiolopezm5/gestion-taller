# Registro de tareas

Estados: `borrador` (falta afinarla tras el diseño de otra tarea) · `preparado` · `en-curso` · `hecho` · `bloqueado` · `descartado`.

## Épicas

Una épica agrupa varias tareas relacionadas. Su `README.md` tiene el objetivo, el orden y las dependencias.

| ID | Fecha | Fase | Título | Tareas | Estado | Carpeta |
|---|---|---|---|---|---|---|
| E-01 | 2026-11-25 | F4 | Plataforma de gestión de clientes y actualizaciones | T-0003 a T-0010 | en-curso | `F4-lanzamiento/E-01-plataforma/` |

## Tareas

Una línea por tarea, la más reciente arriba. En la columna Épica, `—` si la tarea va suelta.

| ID | Fecha | Fase | Épica | Tipo | Prio | Título | Estado | Carpeta |
|---|---|---|---|---|---|---|---|---|
| T-0016 | 2026-12-01 | F4 | E-01 | chore | P1 | Altas de taller y scripts de tenant en modo imagen | borrador | `F4-lanzamiento/E-01-plataforma/T-0016-tenant-scripts-imagen/` |
| T-0015 | 2026-11-28 | F4 | E-01 | feature | P1 | Catálogo de versiones en la plataforma | borrador | `F4-lanzamiento/E-01-plataforma/T-0015-catalogo-versiones/` |
| T-0014 | 2026-11-27 | F4 | E-01 | feature | P1 | Licencias: límites, caducidad, renovación, gracia, suspensión y revocación | borrador | `F4-lanzamiento/E-01-plataforma/T-0014-licencias-limites-caducidad/` |
| T-0013 | 2026-11-27 | F4 | E-01 | feature | P1 | Panel del contrato v1: ficha de instancia, alertas, claves y talleres por asignar | hecho | `F4-lanzamiento/E-01-plataforma/T-0013-panel-contrato-v1/` |
| T-0012 | 2026-11-26 | F4 | E-01 | feature | P1 | Contrato v1 con las instancias (registro, heartbeat y estado deseado firmado) | hecho | `F4-lanzamiento/E-01-plataforma/T-0012-contrato-v1-instancias/` |
| T-0011 | 2026-11-26 | F1 | — | security | P2 | Que server.cjs no se caiga con una URI malformada (SEC-22) · hotfix | preparado | `F1-seguridad/T-0011-server-cjs-uri-malformada/` |
| T-0010 | 2026-11-25 | F4 | E-01 | feature | P1 | Despliegues desde la plataforma y vista de actualizaciones | borrador | `F4-lanzamiento/E-01-plataforma/T-0010-despliegues-y-vista-actualizaciones/` |
| T-0009 | 2026-11-25 | F4 | E-01 | feature | P1 | Actualizador en el host | borrador | `F4-lanzamiento/E-01-plataforma/T-0009-actualizador-host/` |
| T-0008 | 2026-11-25 | F4 | E-01 | feature | P1 | Agente de instancia en la app del taller | borrador | `F4-lanzamiento/E-01-plataforma/T-0008-agente-instancia/` |
| T-0007 | 2026-11-25 | F4 | E-01 | chore | P1 | Cadena de releases: imágenes firmadas, release.json y compose de instancia | hecho | `F4-lanzamiento/E-01-plataforma/T-0007-publicacion-releases/` |
| T-0006 | 2026-11-25 | F4 | E-01 | feature | P1 | Planes y features de plan (licencia firmada con features) | hecho | `F4-lanzamiento/E-01-plataforma/T-0006-planes-licencias-limites/` |
| T-0005 | 2026-11-25 | F4 | E-01 | feature | P1 | Clientes, instancias y talleres gestionados (modelo, estados y panel) | hecho | `F4-lanzamiento/E-01-plataforma/T-0005-gestion-instancias/` |
| T-0004 | 2026-11-25 | F4 | E-01 | feature | P1 | Esqueleto de la plataforma | hecho | `F4-lanzamiento/E-01-plataforma/T-0004-esqueleto-plataforma/` |
| T-0003 | 2026-11-25 | F4 | E-01 | docs | P1 | Diseñar la plataforma de gestión de clientes, licencias y actualizaciones | hecho | `F4-lanzamiento/E-01-plataforma/T-0003-diseno-plataforma/` |
| T-0002 | 2026-11-25 | F1 | — | security | P1 | Sacar la clave de la API de matrículas del docker-compose (SEC-13) · hotfix | hecho | `F1-seguridad/T-0002-clave-matricula-fuera-del-compose/` |
| T-0001 | 2026-11-23 | F1 | — | security | P0 | Desactivar el autorregistro y limitar SUPERADMIN a su taller (SEC-01) · hotfix | hecho | `F1-seguridad/T-0001-registro-superadmin/` |
| T-0000 | 2026-11-23 | F0 | — | docs | — | Sistema multiagente: docs, agentes, skills y generadores | hecho | `../decisions/0001-sistema-multiagente.md` |
