import { PrismaClient } from '@prisma/client';

export const GHOST = '00000000-0000-4000-8000-000000000009';

export const planByCode = (db: PrismaClient, code: string) =>
  db.plan.findUniqueOrThrow({ where: { code } });

/** Marca un plan como predeterminado (directo en BD: el panel se prueba en plans.e2e-spec). */
export async function setDefaultPlan(db: PrismaClient, code: string | null) {
  await db.plan.updateMany({ data: { isDefault: false } });
  if (code)
    await db.plan.update({ where: { code }, data: { isDefault: true } });
}

/** Licencia sembrada directamente en BD. */
export async function seedLicense(
  db: PrismaClient,
  target:
    | { instanceId: string; clientId: string }
    | { tenantId: string; clientId: string },
  planCode = 'BASE',
  featureOverrides: Record<string, boolean> = {},
) {
  const plan = await planByCode(db, planCode);
  return db.license.create({
    data: {
      scope: 'instanceId' in target ? 'INSTANCE' : 'TENANT',
      planId: plan.id,
      featureOverrides,
      ...target,
    },
  });
}
