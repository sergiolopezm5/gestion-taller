import { PrismaClient } from '@prisma/client';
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
    create: { tenantId: tenant.id },
  });

  // 2) Asegurar usuario admin (por email)
  await prisma.user.upsert({
    where: { email },
    update: {
      tenantId: tenant.id,
      role: 'ADMIN',
      password: passwordHash,
    },
    create: {
      email,
      password: passwordHash,
      role: 'ADMIN',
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
