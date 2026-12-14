/**
 * Features por taller (hasta que exista la plataforma).
 *
 *   pnpm tenant:features --list
 *   pnpm tenant:features --tenant <id> [--plate-lookup <on|off>] [--voice-ai <on|off>] [--fluids-lookup <on|off>]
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
            select: {
              plateLookupAllowed: true,
              plateLookupEnabled: true,
              voiceAiAllowed: true,
              fluidsLookupAllowed: true,
              fluidsLookupEnabled: true,
            },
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
          voiceAiAllowed: t.settings?.voiceAiAllowed ?? false,
          fluidsLookupAllowed: t.settings?.fluidsLookupAllowed ?? false,
          fluidsLookupEnabled: t.settings?.fluidsLookupEnabled ?? false,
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

    const features: {
      plateLookupAllowed?: boolean;
      voiceAiAllowed?: boolean;
      fluidsLookupAllowed?: boolean;
    } = {};
    if (args.plateLookup !== undefined)
      features.plateLookupAllowed = args.plateLookup;
    if (args.voiceAi !== undefined) features.voiceAiAllowed = args.voiceAi;
    if (args.fluidsLookup !== undefined)
      features.fluidsLookupAllowed = args.fluidsLookup;
    await prisma.tenantSettings.upsert({
      where: { tenantId: tenant.id },
      update: features,
      create: { tenantId: tenant.id, ...features },
    });
    const label = (on: boolean) => (on ? 'activada' : 'desactivada');
    if (args.plateLookup !== undefined) {
      console.log(
        `Consulta de matrícula ${label(args.plateLookup)} para ${tenant.name} (${tenant.id}).`,
      );
    }
    if (args.voiceAi !== undefined) {
      console.log(
        `IA del asistente de voz ${label(args.voiceAi)} para ${tenant.name} (${tenant.id}).`,
      );
    }
    if (args.fluidsLookup !== undefined) {
      console.log(
        `Fluidos y capacidades por matrícula ${label(args.fluidsLookup)} para ${tenant.name} (${tenant.id}).`,
      );
    }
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
