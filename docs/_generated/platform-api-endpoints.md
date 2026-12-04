<!-- GENERADO por scripts/docs/generate.mjs desde apps/platform-api/src/**/*.controller.ts. NO EDITAR A MANO. -->
# Plataforma · índice de endpoints de platform-api

Total: 59 endpoints en 11 controladores. Sin prefijo global (el proxy de la plataforma añade `/api`).

Formato: `MÉTODO ruta acceso handler dto:Dto (body o query) ⚠flags :línea`. Acceso: O=OWNER, S=SUPPORT, `parcial`=sesión a medias del login (@PartialSession), `público`=@Public, `instancia`=`/v1` con `X-Instance-Id`+clave de instancia (app pública), `token-registro`=`@RegistrationEndpoint` (token de un solo uso en el cuerpo), `+reauth`=@RequireReauth (TOTP de nuevo en los últimos 5 min).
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

## /v1  ·  src/contract/contract.controller.ts
```
POST   /v1/register                         token-registro register dto:RegisterDto  :27
POST   /v1/heartbeat                        instancia      heartbeat dto:HeartbeatDto  :34
POST   /v1/rotate-key                       instancia      rotateKey dto:RotateKeyDto  :44
```

## /health  ·  src/health/health.controller.ts
```
GET    /health                              público        check  ⚠ PÚBLICO  :7
```

## /instances  ·  src/instances/instances.controller.ts  ·  roles clase: O,S
```
GET    /instances                           O,S            list dto:ListInstancesDto  :31
GET    /instances/:id                       O,S            get  :36
POST   /instances                           O,S            createDedicated dto:CreateDedicatedInstanceDto  :41
POST   /instances/saas                      O+reauth       createSaas dto:CreateSaasInstanceDto  :50
PATCH  /instances/:id                       O,S            update dto:UpdateInstanceDto  :61
POST   /instances/:id/registration-token    O,S            regenerateRegistrationToken  :71
POST   /instances/:id/suspend               O+reauth       suspend dto:TransitionDto  :85
POST   /instances/:id/reactivate            O+reauth       reactivate dto:TransitionDto  :98
POST   /instances/:id/delete                O+reauth       remove dto:TransitionDto  :111
POST   /instances/:id/key/rotation          O+reauth       requestKeyRotation dto:ReasonDto  :124
POST   /instances/:id/key/revoke            O+reauth       revokeKey dto:TransitionDto  :137
GET    /instances/:id/alerts                O,S            listAlerts dto:ListAlertsDto  :150
POST   /instances/:id/alerts/:alertId/resolve O,S            resolveAlert  :158
```

## /instances/:id/license  ·  src/licenses/licenses.controller.ts  ·  roles clase: O,S
```
GET    /instances/:id/license               O,S            get  :22
PUT    /instances/:id/license               O+reauth       put dto:PutLicenseDto  :27
```

## /instances/:instanceId/tenants/:id/license  ·  src/licenses/licenses.controller.ts  ·  roles clase: O,S
```
GET    /instances/:instanceId/tenants/:id/license O,S            get  :46
PUT    /instances/:instanceId/tenants/:id/license O+reauth       put dto:PutLicenseDto  :54
```

## /instances/:instanceId/tenants  ·  src/managed-tenants/managed-tenants.controller.ts  ·  roles clase: O,S
```
GET    /instances/:instanceId/tenants       O,S            list dto:ListTenantsDto  :30
GET    /instances/:instanceId/tenants/:id   O,S            get  :38
POST   /instances/:instanceId/tenants       O,S            create dto:CreateTenantDto  :46
PATCH  /instances/:instanceId/tenants/:id   O,S            update dto:UpdateTenantDto  :56
POST   /instances/:instanceId/tenants/:id/assign O,S            assign dto:AssignTenantDto  :67
POST   /instances/:instanceId/tenants/:id/activation-code O+reauth       regenerateActivationCode  :79
POST   /instances/:instanceId/tenants/:id/suspend O+reauth       suspend dto:ReasonDto  :97
POST   /instances/:instanceId/tenants/:id/reactivate O+reauth       reactivate dto:ReasonDto  :111
POST   /instances/:instanceId/tenants/:id/delete O+reauth       remove dto:ReasonDto  :125
```

## /overview  ·  src/overview/overview.controller.ts  ·  roles clase: O,S
```
GET    /overview                            O,S            get  :10
```

## /plans  ·  src/plans/plans.controller.ts  ·  roles clase: O,S
```
GET    /plans                               O,S            list  :23
GET    /plans/:id                           O,S            get  :28
POST   /plans                               O+reauth       create dto:CreatePlanDto  :33
PATCH  /plans/:id                           O+reauth       update dto:UpdatePlanDto  :44
POST   /plans/:id/deactivate                O+reauth       deactivate  :56
POST   /plans/:id/reactivate                O+reauth       reactivate  :68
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
