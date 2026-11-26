/**
 * Da LOGIN y contraseña al rol platform_runtime (creado NOLOGIN por la migración inicial).
 * Lo ejecuta platform-migrate DESPUÉS de `prisma migrate deploy`, con el rol dueño:
 *
 *   DATABASE_URL=<dueño> PLATFORM_RUNTIME_DB_PASSWORD=<clave> node prisma/scripts/grant-runtime-login.cjs
 *
 * Es idempotente. La contraseña solo viaja por entorno y se escapa con format(%L).
 *
 * Con `--check` solo valida las contraseñas (sin tocar la BD): rechaza marcadores
 * CAMBIAR_ y claves cortas, tanto la del runtime como la del rol dueño de DATABASE_URL.
 * platform-migrate lo ejecuta ANTES de migrar.
 */
const { PrismaClient } = require('@prisma/client');

function checkSecrets() {
  const password = process.env.PLATFORM_RUNTIME_DB_PASSWORD || '';
  if (password.length < 16 || /^CAMBIAR/i.test(password)) {
    throw new Error(
      'PLATFORM_RUNTIME_DB_PASSWORD falta, es demasiado corta (mínimo 16) o es un marcador.',
    );
  }
  let ownerPassword = '';
  try {
    ownerPassword = decodeURIComponent(
      new URL(process.env.DATABASE_URL || '').password,
    );
  } catch {
    throw new Error('DATABASE_URL falta o no es una URL válida.');
  }
  if (ownerPassword.length < 16 || /^CAMBIAR/i.test(ownerPassword)) {
    throw new Error(
      'POSTGRES_PASSWORD es demasiado corta (mínimo 16) o es un marcador CAMBIAR_.',
    );
  }
  return password;
}

async function main() {
  const password = checkSecrets();
  if (process.argv.includes('--check')) return;
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRaw`SELECT format('ALTER ROLE platform_runtime LOGIN PASSWORD %L', ${password}::text) AS stmt`;
    await prisma.$executeRawUnsafe(rows[0].stmt);
    console.log('platform_runtime: LOGIN activado.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(`Error: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
