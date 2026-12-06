---
id: T-0041
titulo: Tests del backend en verde (suites rotas, fecha fija y push-http intermitente)
fase: F4-lanzamiento
tipo: bug
feature: F-SAAS
prioridad: P1
estado: preparado
creado: 2026-12-06
epica: E-05
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [qa, backend]
rama: fix/T-0041-tests-backend-en-verde
depende_de: []
---

# T-0041 · Tests del backend en verde

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo y escribe `/ejecutar T-0041`.
¿Por qué esta configuración? Bug con causa desconocida en el test de aislamiento entre talleres (un 401 inesperado puede esconder un fallo real de auth) y un test intermitente.

## Objetivo

En `/release-check` de v0.5.0, `pnpm test` del backend dio 21 tests rojos en 6 suites, los mismos que en `v0.4.1`, más `push-http.spec` que falló en la pasada completa y pasó suelto. Dejar la suite en verde y estable, y entender el 401 del test de aislamiento antes de tocarlo: **no se arregla el test para que pase si el fallo es real**.

## Contexto mínimo (leer solo esto)

- `docs/architecture/testing.md`, `docs/architecture/security.md` (SEC-12).
- `apps/backend/src/security/tenant-isolation.spec.ts:104-139` — monta `JwtStrategy`, `ConfigModule` con `JWT_SECRET` y `JwtModule.register` con el mismo `SECRET`, y aun así **todas** las peticiones responden 401 (esperado 403/404/200). El shell no tenía `JWT_SECRET`. Hipótesis por comprobar: el guard o la estrategia que usan hoy los controllers (`UsersController`, `MaintenanceController`) no es el que registra el test, o `TenantGuard` necesita algo que el módulo no provee. `src/auth/jwt.strategy.ts:15-31`.
- `apps/backend/src/push/push-http.spec.ts:321` — «DELETE /push/subscriptions por endpoint ajeno… ok pero no borra»: falla en la pasada completa (`pnpm test`) y pasa suelto. Sospechar estado compartido entre tests (mocks sin `reset`, orden) o concurrencia de workers.
- `apps/backend/src/capacity/capacity.service.spec.ts:5` — `DATE = '2026-11-23'` fija: desde que esa fecha pasó, `getDayPlan` la trata como día pasado y no devuelve huecos (`capacity.service.ts:1017-1018`, `isToday`/`isPast`). Bomba de tiempo.
- `apps/backend/src/customers/customers.{service,controller}.spec.ts` y `src/vehicles/vehicles.{service,controller}.spec.ts` — plantillas de Nest («should be defined») sin `PrismaService` ni el resto de dependencias.

## Requisitos / criterios de aceptación

- [ ] **Aislamiento**: causa del 401 identificada y escrita en el log. Si es un fallo del test, se arregla el montaje y los casos vuelven a comprobar lo que decían (403/404/200 y `tenantId` del JWT). Si es un fallo real de auth o de tenant, **parar y avisar**: pasa a ser un hotfix con su propio test.
- [ ] **Capacidad**: el test no depende de la fecha real (reloj inyectado o `jest.useFakeTimers().setSystemTime` en una fecha anterior a `DATE`, o `DATE` relativa a hoy). Comprobar que no hay otros tests con fechas fijas que caduquen (`grep -rn "2026-1[12]-" src --include=*.spec.ts`) y tratarlos igual.
- [ ] **Clientes y vehículos**: los 4 specs de plantilla se sustituyen por tests útiles con `PrismaService` mockeado (como mínimo: listar filtra por `tenantId`; leer un id de otro tenant da 404) o se borran si ya hay cobertura equivalente; justificar en el log.
- [ ] **push-http**: causa de la intermitencia identificada; 10 pasadas seguidas de `pnpm test` sin fallos (o `--runInBand` y en paralelo, las dos en verde).
- [ ] `pnpm test`: 0 suites en rojo.
- [ ] Docs: `testing.md` con la norma «sin fechas fijas que caduquen» si no estaba; SEC-12 actualizado si cambia la cobertura de aislamiento.
- [ ] Changelog: «Interno: tests del backend en verde (aislamiento entre talleres, capacidad, clientes, vehículos y avisos).»

## Fuera de alcance

- Cambiar comportamiento de producción salvo que el 401 destape un fallo real (entonces, parar y avisar).
- Lint (T-0040).

## Decisiones abiertas (preguntar al usuario antes de implementar)

- ninguna

## Plan sugerido por agente

1. **qa**: diagnosticar las cuatro causas; plan con la causa de cada una antes de cambiar nada.
2. **qa**: arreglos de tests. **backend** solo si el diagnóstico encuentra un fallo de producción.

## Verificación

```bash
cd apps/backend
pnpm exec jest src/security/tenant-isolation.spec.ts src/capacity src/customers src/vehicles src/push
for i in $(seq 1 10); do pnpm test --silent 2>&1 | grep -E "^Test Suites:"; done
pnpm build
```
