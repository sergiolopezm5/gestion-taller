<!-- GENERADO por scripts/docs/generate.mjs desde apps/platform-api/prisma/schema.prisma. NO EDITAR A MANO. -->
# Plataforma · modelo de datos

9 modelos, 8 enums. BD propia `platform`, sin relación con la de los talleres (ADR 0003). Fuente de verdad: `schema.prisma`; los permisos del rol `platform_runtime` están en las migraciones.
Leyenda: `a→B` relación a B con FK `aId` · `a(fk)→B` FK con otro nombre · `?` opcional · `!u` único · se omiten id, createdAt, updatedAt y relaciones inversas (listas).

## Modelos

- **TeamUser**: email:Str!u, name:Str, passwordHash:Str, role:TeamRole, active:Bool, mustChangePassword:Bool, temporaryPasswordExpiresAt:Date?, totpSecretEnc:Str?, totpPendingSecretEnc:Str?, lastTotpStep:Int?, recoveryCodeHashes:Str[], failedAttempts:Int, lockedUntil:Date?, lastLoginAt:Date?
- **TeamSession**: tokenHmac:Str!u, stage:SessionStage, expiresAt:Date, reauthAt:Date?, revokedAt:Date?, ip:Str?, userAgent:Str?, user→TeamUser
- **AuditEvent**: action:Str, entityType:Str?, entityId:Str?, before:Json?, after:Json?, ip:Str?, userAgent:Str?, actor→TeamUser?
- **Client**: name:Str, taxId:Str?, contactName:Str?, contactEmail:Str?, contactPhone:Str?, notes:Str?, status:ClientStatus, statusReason:Str?, deletedAt:Date?
- **Instance**: name:Str, type:InstanceType, status:InstanceStatus, timezone:Str, updateDeadlineDays:Int, updateWindow:Str, registrationTokenHash:Str?, registrationTokenExpiresAt:Date?, keyHash:Str?, previousKeyHash:Str?, previousKeyExpiresAt:Date?, keyRotationPending:Bool, keyRotationRequestedAt:Date?, currentVersion:Str?, lastContactAt:Date?, lastContactIp:Str?, lastReportedState:Json?, desiredSeq:Int, desiredStateHash:Str?, statusReason:Str?, statusChangedAt:Date?, deletedAt:Date?, client→Client?, license→License?
- **ManagedTenant**: name:Str, platformRef:Str!u, ownerEmail:Str?, adoptionId:Str?, activationCodeHash:Str?, activationCodeExpiresAt:Date?, ownerActivated:Bool, status:ManagedTenantStatus, reportedActiveUsers:Int?, reportedAt:Date?, reportedFeatures:Str[], statusReason:Str?, statusChangedAt:Date?, deletedAt:Date?, instance→Instance, client→Client?, license→License? · @@unique([instanceId,adoptionId])
- **InstanceAlert**: type:InstanceAlertType, detail:Str, resolvedAt:Date?, instance→Instance
- **Plan**: code:Str!u, name:Str, features:Str[], maxUsers:Int?, maxTenants:Int?, active:Bool, isDefault:Bool
- **License**: scope:LicenseScope, featureOverrides:Json, plan→Plan, instance→Instance?, tenant→ManagedTenant?, client→Client

## Enums

- **TeamRole**: OWNER | SUPPORT
- **SessionStage**: PARTIAL | FULL
- **ClientStatus**: ACTIVE | DELETED
- **InstanceType**: SAAS | DEDICATED
- **InstanceStatus**: PENDING_REGISTRATION | ACTIVE | SUSPENDED | DELETED
- **ManagedTenantStatus**: PENDING | ACTIVE | SUSPENDED | DELETED | ADOPTED
- **InstanceAlertType**: SEQ_REGRESSION | MULTIPLE_ORIGINS | UNKNOWN_TENANT_REF | KEY_ROTATION_STALE
- **LicenseScope**: TENANT | INSTANCE
