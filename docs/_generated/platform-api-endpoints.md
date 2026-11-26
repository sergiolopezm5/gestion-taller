<!-- GENERADO por scripts/docs/generate.mjs desde apps/platform-api/src/**/*.controller.ts. NO EDITAR A MANO. -->
# Plataforma · índice de endpoints de platform-api

Total: 41 endpoints en 8 controladores. Sin prefijo global (el proxy de la plataforma añade `/api`).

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

## /clients  ·  src/clients/clients.controller.ts  ·  roles clase: O,S
```
GET    /clients                             O,S            list dto:ListClientsDto  :29
GET    /clients/:id                         O,S            get  :34
POST   /clients                             O,S            create dto:CreateClientDto  :39
PATCH  /clients/:id                         O,S            update dto:UpdateClientDto  :48
POST   /clients/:id/delete                  O+reauth       remove dto:ReasonDto  :58
```

## /health  ·  src/health/health.controller.ts
```
GET    /health                              público        check  ⚠ PÚBLICO  :7
```

## /instances  ·  src/instances/instances.controller.ts  ·  roles clase: O,S
```
GET    /instances                           O,S            list dto:ListInstancesDto  :30
GET    /instances/:id                       O,S            get  :35
POST   /instances                           O,S            createDedicated dto:CreateDedicatedInstanceDto  :40
POST   /instances/saas                      O+reauth       createSaas dto:CreateSaasInstanceDto  :49
PATCH  /instances/:id                       O,S            update dto:UpdateInstanceDto  :60
POST   /instances/:id/registration-token    O,S            regenerateRegistrationToken  :70
POST   /instances/:id/suspend               O+reauth       suspend dto:TransitionDto  :84
POST   /instances/:id/reactivate            O+reauth       reactivate dto:TransitionDto  :97
POST   /instances/:id/delete                O+reauth       remove dto:TransitionDto  :110
```

## /instances/:instanceId/tenants  ·  src/managed-tenants/managed-tenants.controller.ts  ·  roles clase: O,S
```
GET    /instances/:instanceId/tenants       O,S            list dto:ListTenantsDto  :29
GET    /instances/:instanceId/tenants/:id   O,S            get  :37
POST   /instances/:instanceId/tenants       O,S            create dto:CreateTenantDto  :45
PATCH  /instances/:instanceId/tenants/:id   O,S            update dto:UpdateTenantDto  :55
POST   /instances/:instanceId/tenants/:id/activation-code O+reauth       regenerateActivationCode  :66
POST   /instances/:instanceId/tenants/:id/suspend O+reauth       suspend dto:ReasonDto  :84
POST   /instances/:instanceId/tenants/:id/reactivate O+reauth       reactivate dto:ReasonDto  :98
POST   /instances/:instanceId/tenants/:id/delete O+reauth       remove dto:ReasonDto  :112
```

## /overview  ·  src/overview/overview.controller.ts  ·  roles clase: O,S
```
GET    /overview                            O,S            get  :10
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
