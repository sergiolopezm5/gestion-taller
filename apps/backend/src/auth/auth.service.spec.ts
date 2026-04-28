import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';

describe('AuthService', () => {
  let service: AuthService;
  let usersService: {
    findByEmail: jest.Mock;
    createUser: jest.Mock;
  };
  let tenantsService: {
    createTenant: jest.Mock;
  };

  beforeEach(async () => {
    usersService = {
      findByEmail: jest.fn(),
      createUser: jest.fn(),
    };
    tenantsService = {
      createTenant: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: usersService,
        },
        {
          provide: TenantsService,
          useValue: tenantsService,
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('register creates the initial tenant user as SUPERADMIN', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    tenantsService.createTenant.mockResolvedValue({ id: 'tenant-1' });
    usersService.createUser.mockResolvedValue({
      id: 'user-1',
      email: 'owner@taller.com',
    });

    const result = await service.register(
      'owner@taller.com',
      'password123',
      'Taller Norte',
    );

    expect(tenantsService.createTenant).toHaveBeenCalledWith('Taller Norte');
    expect(usersService.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'owner@taller.com',
        tenantId: 'tenant-1',
        role: Role.SUPERADMIN,
      }),
    );
    expect(result).toEqual({
      id: 'user-1',
      email: 'owner@taller.com',
    });
  });
});
