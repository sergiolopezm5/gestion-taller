/**
 * Alta del primer OWNER del equipo de la plataforma.
 *
 *   pnpm team:create-owner --email a@b.c --name "Ana" [--ask-password] [--force-additional]
 *
 * Sin --ask-password genera una contraseña temporal y la muestra una sola vez
 * (el usuario deberá cambiarla en el primer acceso). Solo funciona si no hay
 * ningún OWNER activo, salvo con --force-additional. Queda en la auditoría.
 * Solo necesita DATABASE_URL.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { BCRYPT_COST } from '../../src/auth/auth.service';
import {
  createOwner,
  EmailTakenError,
  OwnerExistsError,
} from '../../src/team/lib/create-owner';
import {
  ArgsError,
  generatePassword,
  parseCreateOwnerArgs,
  validatePassword,
} from './lib/args';
import { promptHidden } from './lib/prompt';

export async function main(argv: string[]) {
  const args = parseCreateOwnerArgs(argv);
  if (!process.env.DATABASE_URL) {
    throw new ArgsError('Falta DATABASE_URL.');
  }

  let password: string;
  if (args.askPassword) {
    password = await promptHidden('Contraseña: ');
    validatePassword(password);
    const confirm = await promptHidden('Repite la contraseña: ');
    if (confirm !== password) {
      throw new ArgsError('Las contraseñas no coinciden.');
    }
  } else {
    password = generatePassword();
  }

  const prisma = new PrismaClient();
  try {
    const user = await createOwner(prisma, {
      email: args.email,
      name: args.name,
      passwordHash: await bcrypt.hash(password, BCRYPT_COST),
      mustChangePassword: !args.askPassword,
      forceAdditional: args.forceAdditional,
    });
    console.log(`OWNER creado: ${user.email} (id ${user.id})`);
    if (!args.askPassword) {
      console.log(`  contraseña temporal: ${password}`);
      console.log('Guárdala ahora: no se vuelve a mostrar.');
    }
    console.log('En el primer acceso se dará de alta el segundo factor (TOTP).');
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    const known =
      error instanceof ArgsError ||
      error instanceof OwnerExistsError ||
      error instanceof EmailTakenError;
    console.error(
      `Error: ${known && error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
}
