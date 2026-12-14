---
id: T-0080
titulo: Borrador autoguardado de «Nueva OT» y «Recibir vehículo», y guardia al actualizar la app
fase: F4-lanzamiento
tipo: feature
feature: F-WO
prioridad: P1
estado: preparado
creado: 2026-12-14
epica: E-09
lanzar:
  modelo: opus
  esfuerzo: high
  modo: plan
  comando: claude --model opus --effort high --permission-mode plan
agentes: [frontend, qa, security]
rama: feat/T-0080-borrador-ot-y-recepcion
depende_de: [T-0079]
---

# T-0080 · Borrador autoguardado de «Nueva OT» y «Recibir vehículo», y guardia al actualizar la app

## Cómo lanzarlo

`claude --model opus --effort high --permission-mode plan` desde la raíz del repo (rama desde `dev`, **después de mergear T-0079**) y escribe `/ejecutar T-0080`.
¿Por qué esta configuración? Guarda datos personales y la firma en el dispositivo (revisión de `security`) y se apoya en el estado que T-0079 sube por encima del modal.

## Objetivo

Segunda tarea de la épica E-09 (leer su `README.md`). Aunque iOS cierre la PWA, la sesión caduque, la página se recargue o se toque un aviso, lo escrito en «Nueva OT» y «Recibir vehículo» (incluida la firma) **se recupera al volver a abrir el formulario**. Además, «Actualizar» (versión nueva) y tocar un aviso push no tiran un formulario a medias sin preguntar.

Decisión del usuario (D-429): borrador en **`localStorage`**, con **caducidad de 24 h**, por taller y usuario. Se borra al crear la OT, al descartar y al cerrar sesión.

## Contexto mínimo (leer solo esto)

- `docs/work/F4-lanzamiento/E-09-no-perder-datos-ot/README.md` (causas 2, 3, 4 y 9).
- `docs/architecture/security.md` (qué se guarda en el navegador; el token **nunca** va a `localStorage`).
- `apps/frontend/src/features/workOrders/components/create-work-order-form.tsx` y `features/workflow/pages/workflow-page.tsx:102, 261-289` («Nueva OT»; tras T-0079, su estado vive fuera del modal).
- `apps/frontend/src/features/appointments/components/receive-vehicle-dialog.tsx` y `receive-vehicle-flow.tsx` («Recibir», clave por cita).
- `apps/frontend/src/features/workOrders/components/signature-pad-field.tsx` (tras T-0079 acepta `value`).
- `apps/frontend/src/features/auth/model/auth-store.tsx` (`logout`; `onSessionExpired` en `:96-99`). Y `features/auth/lib/after-login.ts` (vuelta a la ruta tras el login).
- `apps/frontend/src/shared/pwa/register-sw.ts:76-85` (`applyUpdate` → `reload`), `shared/ui/app-update-notice.tsx` y `shared/ui/toast.tsx:84` (`z-[70]`).
- `apps/frontend/src/shared/pwa/use-sw-navigate.ts:8` (navegación por aviso push sin guardia).
- `apps/frontend/src/shared/ui/use-dirty-guard.ts` (dónde llevar un registro global de «hay un formulario sucio»).

## Requisitos / criterios de aceptación

- [ ] **Hook común** `useFormDraft` (en `shared/forms`), reutilizable por otros formularios más adelante:
  - clave `gt-draft:v1:<tenantId>:<userId>:<formulario>[:<appointmentId>]`;
  - guarda los valores de RHF con *debounce* (~500 ms) y en `visibilitychange → hidden` y `pagehide` (iOS no garantiza `beforeunload`);
  - caducidad de 24 h (se ignora y se borra al leer si ha caducado);
  - versión del esquema (si no cuadra, se descarta);
  - nunca guarda tokens.
- [ ] **«Nueva OT»:** al abrirla con un borrador vigente, se restauran los valores, la firma (dataURL) y las selecciones (cliente, vehículo, temporales, servicios). Sale un aviso en el modal, «Recuperado el borrador de las HH:MM», con «Empezar de cero», que borra el borrador tras confirmar.
- [ ] **«Recibir vehículo»:** lo mismo, con la clave por `appointmentId`. Si la cita ya se recibió (tiene OT), el borrador se descarta.
- [ ] **Se borra** al crear o recibir con éxito, al descartar con confirmación, al cerrar sesión (`logout` limpia todos los `gt-draft:*` del usuario) y al caducar. **No** se borra cuando la sesión caduca sola: es justo cuando más falta hace. Al volver a entrar, el mismo usuario lo recupera; otro usuario del mismo navegador nunca lo ve (la clave lleva `userId` y se comprueba).
- [ ] **Tras la sesión caducada:** al volver a entrar, se vuelve a `/workflow?create=work-order` (o a la agenda) y el formulario se abre con el borrador. Hoy ya se vuelve a la ruta (`after-login`); comprobar que reabre el modal.
- [ ] **Tamaño:** la firma se guarda como dataURL comprimida (PNG o WebP reducida si pasa de ~300 KB). Si `localStorage` está lleno o falla (`QuotaExceededError`, modo privado), se sigue sin borrador y sin romper el formulario; se anota con `console.warn`, sin datos.
- [ ] **«Actualizar» con guardia:** si hay un formulario sucio abierto (registro global de `useDirtyGuard`/`FormModal`), `applyUpdate` pide confirmación: «Tienes un formulario sin guardar. Se guardará como borrador y la app se recargará». Antes de recargar se fuerza el guardado del borrador. Sin formularios sucios, no cambia nada.
- [ ] **Avisos push:** al tocar un aviso con un formulario sucio abierto, se guarda el borrador antes de navegar (o se pregunta; decidirlo en el plan y anotarlo).
- [ ] **Security:** revisar los datos personales y la firma en `localStorage` en equipos compartidos. Mitigación: clave por usuario, borrado al cerrar sesión, caducidad de 24 h y nada de tokens. Si `security` pide más (por ejemplo, cifrado con clave en memoria), se lleva al usuario antes de implementarlo.
- [ ] Tests (regla 8):
  1. rellenar «Nueva OT» y firmar → desmontar todo → montar de nuevo → se restaura todo, también la firma;
  2. lo mismo en «Recibir» con dos citas distintas (borradores separados);
  3. crear con éxito → el borrador desaparece;
  4. `logout` → no queda ningún `gt-draft:*` del usuario;
  5. sesión caducada (`expireSession`) → el borrador sigue;
  6. borrador de hace 25 h → se ignora y se borra;
  7. otro `userId` → no se restaura;
  8. `localStorage.setItem` lanza → el formulario funciona;
  9. `applyUpdate` con un formulario sucio → pide confirmación y guarda antes de recargar.
- [ ] Docs: `docs/architecture/frontend.md` (borradores: `useFormDraft`, claves, caducidad, borrado), `docs/architecture/security.md` (datos en el navegador) y `docs/product/features.md` (F-WO y F-APPT).
- [ ] Changelog (Mejoras): «Nueva OT y Recibir vehículo guardan un borrador mientras escribes, firma incluida: si la app se cierra, se recarga o caduca la sesión, al volver a abrir el formulario recuperas lo que tenías. Al actualizar la app con un formulario a medias, te avisa antes.»

## Fuera de alcance

- Borradores de otros formularios (citas, presupuestos…): el hook queda listo, pero se aplican en otra tarea.
- Volver a entrar desde un modal sin salir de la pantalla (pregunta abierta de la épica).
- Sincronizar borradores entre dispositivos o guardarlos en el servidor.

## Decisiones abiertas (preguntar al usuario antes de implementar)

- Solo si `security` pide más protección que la de D-429.

## Plan sugerido por agente

1. **frontend**: `useFormDraft`, integración en «Nueva OT» y «Recibir», limpieza en `logout`, registro global de formularios sucios, guardia en `applyUpdate` y en la navegación por aviso push.
2. **qa**: los 9 tests y las suites de `shared/forms`, `workOrders`, `appointments`, `auth` y `shared/pwa`.
3. **security**: revisión de los datos en `localStorage` y de la limpieza.

## Verificación

```bash
cd apps/frontend && pnpm lint && pnpm build && pnpm test -- shared/forms workOrders appointments auth shared/pwa
cd ../.. && node scripts/docs/generate.mjs --check
# Docker local (borrando la ejecución anterior):
#  1. Nueva OT → rellenar y firmar → F5 → abrir Nueva OT → «Recuperado el borrador» con todo y la firma
#  2. Recibir vehículo de una cita → rellenar → cerrar la pestaña → volver a abrir → recibir la misma cita → recuperado
#  3. DevTools > Application > Local Storage: gt-draft:v1:… sin tokens; «Cerrar sesión» → desaparece
#  4. Crear la OT → el borrador desaparece
# iPhone (PWA) tras desplegar: rellenar Nueva OT y firmar → cerrar la app desde el multitarea → abrir → Nueva OT → recuperado
```
