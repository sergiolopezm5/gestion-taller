import { PrismaClient } from '@prisma/client';
import { temporaryPasswordExpiry } from './temporary-password';

export class OwnerExistsError extends Error {}
export class EmailTakenError extends Error {}

export interface CreateOwnerInput {
  email: string;
  name: string;
  passwordHash: string;
  mustChangePassword: boolean;
  forceAdditional: boolean;
}

/**
 * Alta de un OWNER por CLI. Solo si no hay ningún OWNER activo, salvo
 * `forceAdditional`. Queda en la auditoría (actor null: no hay sesión).
 */
export async function createOwner(
  prisma: PrismaClient,
  input: CreateOwnerInput,
) {
  const email = input.email.trim().toLowerCase();
  return prisma.$transaction(async (tx) => {
    if (!input.forceAdditional) {
      const owners = await tx.teamUser.count({
        where: { role: 'OWNER', active: true },
      });
      if (owners > 0) {
        throw new OwnerExistsError(
          'Ya existe un OWNER activo. Usa --force-additional para crear otro.',
        );
      }
    }
    if (await tx.teamUser.findUnique({ where: { email } })) {
      throw new EmailTakenError('Ya existe un usuario con ese email.');
    }
    const user = await tx.teamUser.create({
      data: {
        email,
        name: input.name.trim(),
        passwordHash: input.passwordHash,
        role: 'OWNER',
        mustChangePassword: input.mustChangePassword,
        temporaryPasswordExpiresAt: input.mustChangePassword
          ? temporaryPasswordExpiry()
          : null,
      },
    });
    await tx.auditEvent.create({
      data: {
        action: 'team.owner_created_cli',
        entityType: 'TeamUser',
        entityId: user.id,
        after: { email, forceAdditional: input.forceAdditional },
      },
    });
    return user;
  });
}
