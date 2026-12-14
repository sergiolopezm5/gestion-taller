import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const email = 'admin@taller.com';
  const passwordHash = await bcrypt.hash('admin123', 10);

  const tenant =
    (await prisma.tenant.findFirst({ where: { name: 'Taller Demo' } })) ??
    (await prisma.tenant.create({ data: { name: 'Taller Demo' } }));

  await prisma.tenantSettings.upsert({
    where: { tenantId: tenant.id },
    update: {},
    // Solo desarrollo (el seed no corre al desplegar): fluidos por matrícula de serie (T-0073).
    create: { tenantId: tenant.id, fluidsLookupAllowed: true },
  });

  await prisma.scheduleResource.upsert({
    where: {
      tenantId_type_refId: {
        tenantId: tenant.id,
        type: 'CAPACITY',
        refId: null,
      },
    },
    update: {
      isActive: true,
      name: 'Capacidad taller',
    },
    create: {
      tenantId: tenant.id,
      type: 'CAPACITY',
      refId: null,
      name: 'Capacidad taller',
    },
  });

  // 2) Asegurar usuario admin (por email)
  await prisma.user.upsert({
    where: { email },
    update: {
      tenantId: tenant.id,
      role: Role.SUPERADMIN,
      password: passwordHash,
      // T-0046 (SEC-05): resetear la contraseña con el seed cierra las sesiones abiertas.
      tokenVersion: { increment: 1 },
    },
    create: {
      email,
      password: passwordHash,
      role: Role.SUPERADMIN,
      tenantId: tenant.id,
    },
  });

  console.log('Seed OK:', { tenant: tenant.name, admin: email });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
