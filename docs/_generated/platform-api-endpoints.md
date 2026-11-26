<!-- GENERADO por scripts/docs/generate.mjs desde apps/platform-api/src/**/*.controller.ts. NO EDITAR A MANO. -->
# Plataforma · índice de endpoints de platform-api

Total: 18 endpoints en 4 controladores. Sin prefijo global (el proxy de la plataforma añade `/api`).

Formato: `MÉTODO ruta acceso handler dto:Dto (body o query) ⚠flags :línea`. Acceso: O=OWNER, S=SUPPORT, `parcial`=sesión a medias del login (@PartialSession), `público`=@Public, `+reauth`=@RequireReauth (TOTP de nuevo en los últimos 5 min).
El guard global deniega por defecto y el `ValidationPipe` es global. Flags: `PÚBLICO` sin sesión · `sin-@Roles` ruta privada sin roles (el guard la rechaza: revisar).
Diseño y reglas: `docs/architecture/platform.md`.

### Resumen de flags (2)

- POST /auth/login → PÚBLICO
- GET /health → PÚBLICO

## /audit  ·  src/audit/audit.controller.ts
```
GET    /audit                               O,S            list dto:ListAuditDto  :10
```

## /auth  ·  src/auth/auth.controller.ts
```
POST   /auth/login                          público        login dto:LoginDto  ⚠ PÚBLICO  :26
POST   /auth/totp                           parcial        totp dto:TotpDto  :45
POST   /auth/password                       parcial        password dto:ChangePasswordDto  :65
POST   /auth/2fa/setup                      parcial        setup  :82
POST   /auth/2fa/enable                     parcial        enable dto:CodeDto  :91
GET    /auth/me                             O,S            me  :109
POST   /auth/reauth                         O,S            reauth dto:CodeDto  :116
POST   /auth/logout                         O,S            logout  :127
POST   /auth/logout-all                     O,S            logoutAll  :139
```

## /health  ·  src/health/health.controller.ts
```
GET    /health                              público        check  ⚠ PÚBLICO  :7
```

## /team  ·  src/team/team.controller.ts  ·  roles clase: O
```
GET    /team                                O              list  :23
POST   /team                                O+reauth       create dto:CreateTeamUserDto  :28
PATCH  /team/:id/role                       O+reauth       changeRole dto:ChangeRoleDto  :38
POST   /team/:id/deactivate                 O+reauth       deactivate  :49
POST   /team/:id/reactivate                 O+reauth       reactivate  :60
POST   /team/:id/reset-2fa                  O+reauth       resetTwoFactor  :71
POST   /team/:id/revoke-sessions            O+reauth       revokeSessions  :82
```
