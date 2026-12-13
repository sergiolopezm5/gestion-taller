import { UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { jwtTestConfigProvider } from '../testing/jwt-test-config';
import { JwtStrategy } from './jwt.strategy';

/** SEC-05 (T-0046): el token se revalida contra la BD en cada petición. */
describe('JwtStrategy.validate', () => {
  const config = (jwtTestConfigProvider('secreto') as { useValue: any })
    .useValue;
  let findUnique: jest.Mock;
  let strategy: JwtStrategy;

  const dbUser = (over: Partial<Record<string, unknown>> = {}) => ({
    tenantId: 'tenant-a',
    role: Role.SUPERADMIN,
    tokenVersion: 0,
    ...over,
  });

  beforeEach(() => {
    findUnique = jest.fn();
    strategy = new JwtStrategy(config, {
      user: { findUnique },
    } as unknown as PrismaService);
  });

  it('busca el usuario por PK y solo pide taller, rol y versión', async () => {
    findUnique.mockResolvedValue(dbUser());
    await strategy.validate({
      sub: 'u1',
      tenantId: 'tenant-a',
      role: Role.SUPERADMIN,
      ver: 0,
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'u1' },
      select: { tenantId: true, role: true, tokenVersion: true },
    });
  });

  it('SEC-05: el rol de request.user es el de la BD, no el del token', async () => {
    findUnique.mockResolvedValue(dbUser({ role: Role.MECHANIC }));
    await expect(
      strategy.validate({
        sub: 'u1',
        tenantId: 'tenant-a',
        role: Role.SUPERADMIN,
        ver: 0,
      }),
    ).resolves.toEqual({
      userId: 'u1',
      tenantId: 'tenant-a',
      role: Role.MECHANIC,
    });
  });

  it('SEC-05: usuario borrado → 401', async () => {
    findUnique.mockResolvedValue(null);
    await expect(
      strategy.validate({
        sub: 'u1',
        tenantId: 'tenant-a',
        role: Role.SUPERADMIN,
        ver: 0,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('SEC-05: token con una versión de sesión vieja → 401', async () => {
    findUnique.mockResolvedValue(dbUser({ tokenVersion: 3 }));
    await expect(
      strategy.validate({
        sub: 'u1',
        tenantId: 'tenant-a',
        role: Role.SUPERADMIN,
        ver: 2,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('tenant del token distinto al de la BD → 401', async () => {
    findUnique.mockResolvedValue(dbUser({ tenantId: 'tenant-b' }));
    await expect(
      strategy.validate({
        sub: 'u1',
        tenantId: 'tenant-a',
        role: Role.SUPERADMIN,
        ver: 0,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('token sin tenantId → 401', async () => {
    findUnique.mockResolvedValue(dbUser());
    await expect(
      strategy.validate({ sub: 'u1', role: Role.SUPERADMIN, ver: 0 } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('token sin sub → 401 sin consultar la BD', async () => {
    await expect(
      strategy.validate({ tenantId: 'tenant-a', role: Role.ADMIN } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('un token emitido antes de T-0046 (sin ver) vale mientras la versión sea 0', async () => {
    findUnique.mockResolvedValue(dbUser());
    await expect(
      strategy.validate({
        sub: 'u1',
        tenantId: 'tenant-a',
        role: Role.SUPERADMIN,
      }),
    ).resolves.toEqual({
      userId: 'u1',
      tenantId: 'tenant-a',
      role: Role.SUPERADMIN,
    });
  });

  it('un token sin ver deja de valer en cuanto la versión sube', async () => {
    findUnique.mockResolvedValue(dbUser({ tokenVersion: 1 }));
    await expect(
      strategy.validate({
        sub: 'u1',
        tenantId: 'tenant-a',
        role: Role.SUPERADMIN,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
