import { ConflictException } from '@nestjs/common';
import { Prisma, PrismaClient, Role } from '@prisma/client';

export const DUPLICATE_EMAIL_MESSAGE = 'Ya existe un usuario con ese email.';

export interface CreateTenantWithOwnerInput {
  workshopName: string;
  email: string;
  passwordHash: string;
  displayName?: string;
}

/** Cliente mínimo necesario (PrismaService y PrismaClient lo cumplen). */
export type TenantCreatorClient = Pick<PrismaClient, '$transaction'>;

/**
 * Crea un taller (tenant + ajustes + recurso de capacidad) y su usuario
 * principal SUPERADMIN en una única transacción. Compartido por el registro
 * y por el script de alta.
 */
export async function createTenantWithOwner(
  prisma: TenantCreatorClient,
  input: CreateTenantWithOwnerInput,
) {
  const displayName = input.displayName?.trim() || undefined;

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { email: input.email },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(DUPLICATE_EMAIL_MESSAGE);
      }

      const tenant = await tx.tenant.create({
        data: {
          name: input.workshopName,
          settings: { create: {} },
          scheduleResources: {
            create: { type: 'CAPACITY', name: 'Capacidad taller' },
          },
        },
      });

      const user = await tx.user.create({
        data: {
          email: input.email,
          displayName,
          password: input.passwordHash,
          tenantId: tenant.id,
          role: Role.SUPERADMIN,
        },
      });

      return { tenant, user };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(DUPLICATE_EMAIL_MESSAGE);
    }
    throw error;
  }
}
