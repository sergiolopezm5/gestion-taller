import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: {
      findFirst: jest.Mock;
      count: jest.Mock;
      delete: jest.Mock;
    };
    appointment: { count: jest.Mock };
    timeEntry: { count: jest.Mock };
    workOrderServiceLabor: { count: jest.Mock };
    workOrderInspection: { count: jest.Mock };
    $transaction: jest.Mock;
  };
  let tx: {
    userWorkOrderCardPrefs: { deleteMany: jest.Mock };
    user: { delete: jest.Mock };
  };

  beforeEach(async () => {
    tx = {
      userWorkOrderCardPrefs: {
        deleteMany: jest.fn(),
      },
      user: {
        delete: jest.fn(),
      },
    };

    prisma = {
      user: {
        findFirst: jest.fn(),
        count: jest.fn(),
        delete: jest.fn(),
      },
      appointment: { count: jest.fn() },
      timeEntry: { count: jest.fn() },
      workOrderServiceLabor: { count: jest.fn() },
      workOrderInspection: { count: jest.fn() },
      $transaction: jest.fn(
        async (callback: (client: typeof tx) => Promise<void>) => callback(tx),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('blocks demoting the last SUPERADMIN of a tenant', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'owner@taller.com',
      role: Role.SUPERADMIN,
    });
    prisma.user.count.mockResolvedValue(1);

    await expect(
      service.updateTenantUser('tenant-1', 'user-1', { role: Role.ADMIN }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks deleting your own user account', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'owner@taller.com',
      role: Role.SUPERADMIN,
    });

    await expect(
      service.deleteTenantUser('tenant-1', 'user-1', 'user-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deletes preferences and user when there is no historical data', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-2',
      tenantId: 'tenant-1',
      email: 'staff@taller.com',
      role: Role.ADMIN,
    });
    prisma.appointment.count.mockResolvedValue(0);
    prisma.timeEntry.count.mockResolvedValue(0);
    prisma.workOrderServiceLabor.count.mockResolvedValue(0);
    prisma.workOrderInspection.count.mockResolvedValue(0);

    const result = await service.deleteTenantUser(
      'tenant-1',
      'actor-1',
      'user-2',
    );

    expect(tx.userWorkOrderCardPrefs.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-1',
        userId: 'user-2',
      },
    });
    expect(tx.user.delete).toHaveBeenCalledWith({
      where: {
        id: 'user-2',
      },
    });
    expect(result).toEqual({ success: true });
  });
});
