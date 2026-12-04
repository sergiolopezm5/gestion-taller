# T-0006 · Log

## 2026-11-28 · Sesión 1 (/ejecutar)

- Rama `feat/T-0006-planes-licencias-limites` desde `dev`.
- Plan aprobado: `~/.claude/plans/t-0006-curried-ullman-of-dde24f0a-c53c-43c5-984d-b3e30992495a.md`.
- Decisiones del usuario:
  1. No se importa `plateLookupAllowed` del taller en producción. El OWNER crea su licencia a mano y, mientras `license: null`, no cambia nada.
  2. La migración precarga `BASE` (sin features) y `COMPLETO` (`plateLookup` + `aiEstimation`), sin límites y sin predeterminado.
  3. `null` = sin límite en `maxUsers` y `maxTenants`.
  4. Licencia automática con el plan predeterminado (`Plan.isDefault`, como mucho uno, ninguno al principio):
     - se aplica en las 3 altas (dedicada, taller SaaS y asignación de un adoptado de la SaaS);
     - el formulario trae un selector de plan;
     - un plan distinto del predeterminado exige OWNER + reauth;
     - SUPPORT solo da de alta con el predeterminado.
- Decisiones propias:
  - el `code` del plan es inmutable;
  - un plan desactivado queda congelado: no admite PATCH ni licencias nuevas, y ninguna licencia puede pasar a él;
  - el predeterminado no se desactiva;
  - un taller DELETED conserva su licencia en BD y en el estado firmado;
  - en una dedicada, `tenants[].license` va siempre a `null`;
  - "Sin licencia" cuenta las dedicadas no borradas y los talleres SaaS en PENDING, ACTIVE o SUSPENDED con cliente.
- Ejecución:
  - **backend:** migración `20261128084134_t0006_plans_licenses`, `plans`, `licenses`, licencia automática, `license` en el estado firmado y contrato v1.
  - **frontend:** `/planes`, sección Licencia, selector de plan en las altas y tarjeta "Sin licencia". `Switch` copiado del taller para las features.
  - **qa:** backend LISTO, web LISTO.
  - **security:** APTO, sin P1 ni P2. Los 3 P3 se corrigieron antes de cerrar:
    - bloqueos de planes en orden fijo + reintento + filtro 40P01 → 409;
    - `FOR UPDATE` de la licencia en el PUT;
    - el esquema v1 exige las claves actuales del catálogo, así que retirar una feature necesita v2 (documentado).
  - La auditoría de plan registra `null` como `'unlimited'`, porque el sanitizador quita los `null`.
- Verificación (2026-11-28):
  - platform-api: lint ok, build ok, `pnpm test` con 207 tests en verde y `test:e2e:db` con 372 en verde.
  - platform-web: lint ok, build ok, 113 tests en verde.
  - `generate.mjs --check` ok. Sin cambios en `apps/backend` ni en `apps/frontend`.
  - El stack local de la plataforma se recreó con `down -v` y la migración se aplicó.
- Decisiones del registro: D-072 a D-077.
- Riesgos que quedan:
  - T-0008a debe aplicar "`license: null` no cambia nada".
  - Al desplegar, `seq` sube una vez en todas las instancias.
  - SEC-16 crece de impacto: un OWNER puede cambiar las features de todos los talleres.

2026-11-28 · cerrada (hecho), aprobada por el usuario; modelo opus, esfuerzo high, modo plan.
- **Notas para afinar las tareas siguientes** (con `/nuevo-prompt`):
  - **T-0008a:**
    - con `license: null` no se tocan los indicadores locales (D-077, SEC-25);
    - al desplegar T-0006, `seq` sube una vez en todas las instancias;
    - el esquema v1 exige las claves actuales de `features`;
    - hay fixtures de dedicada y de SaaS (`desired-state.saas.example.payload.json`, sin JWS).
  - **T-0014:**
    - ya están hechos los bloqueos de planes en orden fijo, el reintento del predeterminado, el filtro 40P01 → 409 y el `FOR UPDATE` de la licencia en el PUT;
    - `license` admite campos aditivos (`state`, `expiresAt`, `graceDays`, `limits`).
