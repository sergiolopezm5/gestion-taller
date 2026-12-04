import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { LicenseScope, Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { AuthContext } from '../../common/auth-context';
import { RequestMeta } from '../../common/http/request-meta';
import { assertFreshReauth } from '../../common/reauth';

export interface LockedPlan {
  id: string;
  code: string;
  active: boolean;
  isDefault: boolean;
}

/**
 * Bloquea planes con FOR SHARE (no se pueden desactivar, editar ni cambiar de marca mientras se
 * usan). SIEMPRE en una sola consulta y ordenados por id: cualquier operación que necesite
 * varios planes (p. ej. el predeterminado y el elegido, o el nuevo y el anterior predeterminado)
 * los toma en el mismo orden y no se interbloquea con las demás.
 */
export async function lockPlansShared(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<LockedPlan[]> {
  if (ids.length === 0) return [];
  return tx.$queryRaw<LockedPlan[]>`
    SELECT "id", "code", "active", "isDefault" FROM "Plan"
    WHERE "id" = ANY(${ids}::text[]) ORDER BY "id" FOR SHARE`;
}

/**
 * Bloquea un plan y comprueba que existe. Sin comprobar `active`: lo decide quien llama
 * (cambiar solo sobrescrituras de una licencia que ya usa un plan desactivado es válido).
 */
export async function lockPlan(
  tx: Prisma.TransactionClient,
  planId: string,
): Promise<LockedPlan> {
  const [plan] = await lockPlansShared(tx, [planId]);
  if (!plan) throw new BadRequestException('El plan indicado no existe.');
  return plan;
}

export function assertPlanActive(plan: LockedPlan) {
  if (!plan.active) {
    throw new ConflictException(
      'El plan está desactivado: no admite licencias nuevas ni cambios a él.',
    );
  }
}

const defaultPlanId = async (tx: Prisma.TransactionClient) => {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Plan" WHERE "isDefault"`;
  return row?.id ?? null;
};

/**
 * Bloquea (en orden de id) el plan predeterminado y el elegido. Como el predeterminado se lee
 * antes de bloquearlo, se vuelve a comprobar con el bloqueo tomado; si cambió justo entonces se
 * repite una vez y, si vuelve a cambiar, 409 (nunca un 500).
 */
async function lockDefaultAndChosen(
  tx: Prisma.TransactionClient,
  chosenId: string | undefined,
): Promise<{ defaultPlan: LockedPlan | null; chosen: LockedPlan | null }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = await defaultPlanId(tx);
    const ids = [...new Set([before, chosenId].filter(Boolean))];
    const locked = await lockPlansShared(tx, ids);
    if ((await defaultPlanId(tx)) !== before) continue;
    return {
      defaultPlan: locked.find((plan) => plan.id === before) ?? null,
      chosen: locked.find((plan) => plan.id === chosenId) ?? null,
    };
  }
  throw new ConflictException(
    'El plan predeterminado cambió mientras tanto. Recarga e inténtalo de nuevo.',
  );
}

export interface AutomaticLicenseInput {
  actor: AuthContext;
  meta: RequestMeta;
  audit: AuditService;
  scope: LicenseScope;
  /** Id de la instancia dedicada (INSTANCE) o del taller (TENANT), ya creado y bloqueado. */
  targetId: string;
  /** Cliente de la instancia o del taller: nunca viene del cuerpo de la petición. */
  clientId: string;
  /** Plan elegido; sin él, el predeterminado (si hay). */
  planId?: string;
}

/**
 * Licencia automática al dar de alta una dedicada, un taller de la SaaS o al asignar un
 * adoptado de la SaaS. Debe llamarse DENTRO de la transacción del alta.
 * - Sin `planId`: el predeterminado; si no hay ninguno, no se crea licencia (devuelve `null`).
 * - Un `planId` distinto del predeterminado exige OWNER y reauth reciente (403).
 * - La auditoría lleva `automatic: true`.
 */
export async function createAutomaticLicense(
  tx: Prisma.TransactionClient,
  input: AutomaticLicenseInput,
): Promise<{ id: string; planCode: string } | null> {
  const { defaultPlan, chosen } = await lockDefaultAndChosen(tx, input.planId);
  let plan: LockedPlan;
  if (input.planId === undefined) {
    if (!defaultPlan) return null;
    plan = defaultPlan;
  } else if (defaultPlan && defaultPlan.id === input.planId) {
    plan = defaultPlan;
  } else {
    if (input.actor.user.role !== 'OWNER') {
      throw new ForbiddenException(
        'Solo el propietario puede elegir un plan distinto del predeterminado.',
      );
    }
    assertFreshReauth(input.actor);
    if (!chosen) throw new BadRequestException('El plan indicado no existe.');
    plan = chosen;
  }
  assertPlanActive(plan);

  const created = await tx.license.create({
    data: {
      scope: input.scope,
      planId: plan.id,
      clientId: input.clientId,
      featureOverrides: {},
      ...(input.scope === 'INSTANCE'
        ? { instanceId: input.targetId }
        : { tenantId: input.targetId }),
    },
    select: { id: true },
  });
  await input.audit.record(
    {
      actorId: input.actor.user.id,
      action: 'license.created',
      entityType: 'License',
      entityId: created.id,
      after: {
        scope: input.scope,
        [input.scope === 'INSTANCE' ? 'instanceId' : 'tenantId']:
          input.targetId,
        clientId: input.clientId,
        plan: plan.code,
        featureOverrides: {},
        automatic: true,
      },
      ...input.meta,
    },
    tx,
  );
  return { id: created.id, planCode: plan.code };
}
