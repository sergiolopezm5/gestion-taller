import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';

describe('AuthService', () => {
  let service: AuthService;
  let usersService: { findByEmail: jest.Mock };
  let tenantsService: { createTenantWithOwner: jest.Mock };
  let jwtService: { sign: jest.Mock };

  beforeEach(async () => {
    usersService = { findByEmail: jest.fn() };
    tenantsService = { createTenantWithOwner: jest.fn() };
    jwtService = { sign: jest.fn().mockReturnValue('signed') };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: TenantsService, useValue: tenantsService },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('register delega en createTenantWithOwner con la contraseña hasheada', async () => {
    tenantsService.createTenantWithOwner.mockResolvedValue({
      tenant: { id: 'tenant-1' },
      user: {
        id: 'user-1',
        email: 'owner@taller.com',
        displayName: null,
        role: Role.SUPERADMIN,
      },
    });

    const result = await service.register(
      'owner@taller.com',
      'password123',
      'Taller Norte',
    );

    const input = tenantsService.createTenantWithOwner.mock.calls[0][0];
    expect(input).toEqual(
      expect.objectContaining({
        workshopName: 'Taller Norte',
        email: 'owner@taller.com',
      }),
    );
    expect(input.passwordHash).not.toBe('password123');
    expect(await bcrypt.compare('password123', input.passwordHash)).toBe(true);
    expect(result).toEqual({
      id: 'user-1',
      email: 'owner@taller.com',
      displayName: null,
    });
  });

  it('register propaga el 409 si el email ya existe', async () => {
    tenantsService.createTenantWithOwner.mockRejectedValue(
      new ConflictException('Ya existe un usuario con ese email.'),
    );

    await expect(
      service.register('owner@taller.com', 'password123', 'Taller Norte'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('login firma la versión de sesión del usuario (ver, T-0046)', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      tenantId: 'tenant-1',
      role: Role.ADMIN,
      tokenVersion: 4,
      password: await bcrypt.hash('secreta', 4),
    });

    await expect(service.login('a@a.com', 'secreta')).resolves.toEqual({
      access_token: 'signed',
    });
    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 'user-1',
      tenantId: 'tenant-1',
      role: Role.ADMIN,
      ver: 4,
    });
  });
});
