import { ConflictException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import {
  createTenantWithOwner,
  DUPLICATE_EMAIL_MESSAGE,
} from './create-tenant-with-owner';

function buildPrisma() {
  const tx = {
    user: { findUnique: jest.fn(), create: jest.fn() },
    tenant: { create: jest.fn() },
  };
  const outside = {
    user: { findUnique: jest.fn(), create: jest.fn() },
    tenant: { create: jest.fn() },
  };
  const prisma = {
    ...outside,
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  return { prisma, tx, outside };
}

const input = {
  workshopName: 'Taller Norte',
  email: 'dueno@taller.com',
  passwordHash: '$2a$10$hash',
  displayName: '  Ana  ',
};

describe('createTenantWithOwner', () => {
  it('crea tenant y SUPERADMIN dentro de una única transacción', async () => {
    const { prisma, tx, outside } = buildPrisma();
    tx.user.findUnique.mockResolvedValue(null);
    tx.tenant.create.mockResolvedValue({ id: 't1', name: 'Taller Norte' });
    tx.user.create.mockResolvedValue({ id: 'u1', email: input.email });

    const result = await createTenantWithOwner(prisma as any, input);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.tenant.create).toHaveBeenCalledWith({
      data: {
        name: 'Taller Norte',
        settings: { create: {} },
        scheduleResources: {
          create: { type: 'CAPACITY', name: 'Capacidad taller' },
        },
      },
    });
    expect(tx.user.create).toHaveBeenCalledWith({
      data: {
        email: input.email,
        displayName: 'Ana',
        password: input.passwordHash,
        tenantId: 't1',
        role: Role.SUPERADMIN,
      },
    });
    expect(result.user.id).toBe('u1');
    expect(outside.user.findUnique).not.toHaveBeenCalled();
    expect(outside.tenant.create).not.toHaveBeenCalled();
    expect(outside.user.create).not.toHaveBeenCalled();
  });

  it('displayName vacío se guarda como undefined', async () => {
    const { prisma, tx } = buildPrisma();
    tx.user.findUnique.mockResolvedValue(null);
    tx.tenant.create.mockResolvedValue({ id: 't1' });
    tx.user.create.mockResolvedValue({ id: 'u1' });

    await createTenantWithOwner(prisma as any, {
      ...input,
      displayName: '   ',
    });

    expect(tx.user.create.mock.calls[0][0].data.displayName).toBeUndefined();
  });

  it('si user.create falla rechaza y no hay escrituras fuera de la transacción', async () => {
    const { prisma, tx, outside } = buildPrisma();
    tx.user.findUnique.mockResolvedValue(null);
    tx.tenant.create.mockResolvedValue({ id: 't1' });
    tx.user.create.mockRejectedValue(new Error('boom'));

    await expect(createTenantWithOwner(prisma as any, input)).rejects.toThrow(
      'boom',
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(outside.tenant.create).not.toHaveBeenCalled();
    expect(outside.user.create).not.toHaveBeenCalled();
  });

  it('email duplicado: 409 y no crea el tenant', async () => {
    const { prisma, tx } = buildPrisma();
    tx.user.findUnique.mockResolvedValue({ id: 'existente' });

    const promise = createTenantWithOwner(prisma as any, input);

    await expect(promise).rejects.toBeInstanceOf(ConflictException);
    await expect(promise).rejects.toThrow(DUPLICATE_EMAIL_MESSAGE);
    expect(tx.tenant.create).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('P2002 (carrera entre dos altas) se traduce a 409', async () => {
    const { prisma, tx } = buildPrisma();
    tx.user.findUnique.mockResolvedValue(null);
    tx.tenant.create.mockResolvedValue({ id: 't1' });
    tx.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(createTenantWithOwner(prisma as any, input)).rejects.toThrow(
      new ConflictException(DUPLICATE_EMAIL_MESSAGE),
    );
  });

  it('otros códigos de Prisma no se enmascaran como 409', async () => {
    const { prisma, tx } = buildPrisma();
    tx.user.findUnique.mockResolvedValue(null);
    tx.tenant.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('x', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );

    await expect(
      createTenantWithOwner(prisma as any, input),
    ).rejects.not.toBeInstanceOf(ConflictException);
  });
});
