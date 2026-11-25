/**
 * Features por taller (hasta que exista la plataforma).
 *
 *   pnpm tenant:features --list
 *   pnpm tenant:features --tenant <id> --plate-lookup <on|off>
 */
import { PrismaClient } from '@prisma/client';
import { ArgsError, parseSetFeaturesArgs } from './lib/args';

export async function main(argv: string[]) {
  const args = parseSetFeaturesArgs(argv);
  const prisma = new PrismaClient();
  try {
    if (args.mode === 'list') {
      const tenants = await prisma.tenant.findMany({
        select: {
          id: true,
          name: true,
          createdAt: true,
          settings: {
            select: { plateLookupAllowed: true, plateLookupEnabled: true },
          },
          _count: { select: { users: true } },
        },
        orderBy: { createdAt: 'asc' },
      });
      console.table(
        tenants.map((t) => ({
          id: t.id,
          nombre: t.name,
          creado: t.createdAt.toISOString(),
          plateLookupAllowed: t.settings?.plateLookupAllowed ?? false,
          plateLookupEnabled: t.settings?.plateLookupEnabled ?? false,
          usuarios: t._count.users,
        })),
      );
      return;
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: args.tenantId },
      select: { id: true, name: true },
    });
    if (!tenant) throw new ArgsError(`No existe el tenant ${args.tenantId}.`);

    await prisma.tenantSettings.upsert({
      where: { tenantId: tenant.id },
      update: { plateLookupAllowed: args.plateLookup },
      create: { tenantId: tenant.id, plateLookupAllowed: args.plateLookup },
    });
    console.log(
      `Consulta de matrícula ${args.plateLookup ? 'activada' : 'desactivada'} para ${tenant.name} (${tenant.id}).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    const message =
      error instanceof Error && error.message ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exit(1);
  });
}
