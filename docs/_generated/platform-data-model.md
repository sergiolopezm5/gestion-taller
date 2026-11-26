<!-- GENERADO por scripts/docs/generate.mjs desde apps/platform-api/prisma/schema.prisma. NO EDITAR A MANO. -->
# Plataforma · modelo de datos

3 modelos, 2 enums. BD propia `platform`, sin relación con la de los talleres (ADR 0003). Fuente de verdad: `schema.prisma`; los permisos del rol `platform_runtime` están en las migraciones.
Leyenda: `a→B` relación a B con FK `aId` · `a(fk)→B` FK con otro nombre · `?` opcional · `!u` único · se omiten id, createdAt, updatedAt y relaciones inversas (listas).

## Modelos

- **TeamUser**: email:Str!u, name:Str, passwordHash:Str, role:TeamRole, active:Bool, mustChangePassword:Bool, temporaryPasswordExpiresAt:Date?, totpSecretEnc:Str?, totpPendingSecretEnc:Str?, lastTotpStep:Int?, recoveryCodeHashes:Str[], failedAttempts:Int, lockedUntil:Date?, lastLoginAt:Date?
- **TeamSession**: tokenHmac:Str!u, stage:SessionStage, expiresAt:Date, reauthAt:Date?, revokedAt:Date?, ip:Str?, userAgent:Str?, user→TeamUser
- **AuditEvent**: action:Str, entityType:Str?, entityId:Str?, before:Json?, after:Json?, ip:Str?, userAgent:Str?, actor→TeamUser?

## Enums

- **TeamRole**: OWNER | SUPPORT
- **SessionStage**: PARTIAL | FULL
