/**
 * Alta de un taller con su usuario principal SUPERADMIN.
 *
 *   pnpm tenant:create --name "Taller Norte" --email dueno@taller.com [--display-name "Ana"] [--ask-password]
 *
 * Sin --ask-password genera una contraseña aleatoria y la muestra una sola vez.
 */
import * as bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { createTenantWithOwner } from '../../src/tenants/lib/create-tenant-with-owner';
import {
  ArgsError,
  generatePassword,
  parseCreateTenantArgs,
  validatePassword,
} from './lib/args';
import { promptHidden } from './lib/prompt';

export async function main(argv: string[]) {
  const args = parseCreateTenantArgs(argv);

  let password: string;
  let generated = false;
  if (args.askPassword) {
    password = await promptHidden('Contraseña: ');
    validatePassword(password);
    const confirm = await promptHidden('Repite la contraseña: ');
    if (confirm !== password)
      throw new ArgsError('Las contraseñas no coinciden.');
  } else {
    password = generatePassword();
    generated = true;
  }

  const prisma = new PrismaClient();
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const { tenant, user } = await createTenantWithOwner(prisma, {
      workshopName: args.name,
      email: args.email,
      passwordHash,
      displayName: args.displayName,
    });

    console.log(`Taller creado: ${tenant.name}`);
    console.log(`  tenantId: ${tenant.id}`);
    console.log(`  email:    ${user.email} (SUPERADMIN)`);
    if (generated) {
      console.log(`  contraseña: ${password}`);
      console.log('Guárdala ahora: no se vuelve a mostrar.');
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
