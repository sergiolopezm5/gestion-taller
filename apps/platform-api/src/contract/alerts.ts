import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';

export type AlertType =
  | 'SEQ_REGRESSION'
  | 'MULTIPLE_ORIGINS'
  | 'UNKNOWN_TENANT_REF'
  | 'KEY_ROTATION_STALE';

/**
 * Abre una alerta si no hay ya una abierta del mismo tipo para la instancia. Va con
 * `ON CONFLICT DO NOTHING` (un P2002 abortaría la transacción) y solo audita si insertó.
 * `detail` solo lleva texto del sistema o valores ya validados, y siempre <= 500.
 */
export async function raiseAlert(
  tx: Prisma.TransactionClient,
  audit: AuditService,
  instanceId: string,
  type: AlertType,
  detail: string,
  now: Date,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO "InstanceAlert" ("id", "instanceId", "type", "detail", "createdAt")
    VALUES (${randomUUID()}, ${instanceId}, ${type}::"InstanceAlertType", ${detail.slice(0, 500)}, ${now})
    ON CONFLICT ("instanceId", "type") WHERE "resolvedAt" IS NULL DO NOTHING
    RETURNING "id"`;
  if (rows.length === 0) return false;
  await audit.record(
    {
      action: 'instance.alert_raised',
      entityType: 'Instance',
      entityId: instanceId,
      after: { type, alertId: rows[0].id },
    },
    tx,
  );
  return true;
}
