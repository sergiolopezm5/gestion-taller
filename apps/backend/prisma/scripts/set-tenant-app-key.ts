/**
 * Rota la clave pública de la PWA de un taller (D-247). Crea la fila de marca si no existe.
 *
 *   pnpm tenant:app-key --rotate <tenantId>
 *
 * Las PWA ya instaladas pierden el icono hasta que se abren con sesión: la clave de su
 * manifiesto deja de existir y la app guarda la nueva al iniciar sesión.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { randomBytes } from 'crypto';
import { ArgsError, parseAppKeyArgs } from './lib/args';

const KEY_ATTEMPTS = 3;

export async function main(argv: string[]) {
  const args = parseAppKeyArgs(argv);
  const prisma = new PrismaClient();
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: args.tenantId },
      select: { id: true, name: true },
    });
    if (!tenant) throw new ArgsError(`No existe el tenant ${args.tenantId}.`);

    for (let attempt = 0; attempt < KEY_ATTEMPTS; attempt++) {
      const appKey = randomBytes(18).toString('base64url');
      try {
        await prisma.tenantBranding.upsert({
          where: { tenantId: tenant.id },
          update: { appKey },
          create: { tenantId: tenant.id, appKey },
          select: { id: true },
        });
        console.log(
          `Clave de la app rotada para ${tenant.name} (${tenant.id}): ${appKey}`,
        );
        console.log(
          'Aviso: las PWA ya instaladas pierden el icono hasta que se abren con sesión.',
        );
        return;
      } catch (error) {
        // La clave chocó con otra (o dos peticiones crearon la fila a la vez): se reintenta.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        )
          continue;
        throw error;
      }
    }
    throw new Error(
      `No se ha podido generar una clave única tras ${KEY_ATTEMPTS} intentos.`,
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
