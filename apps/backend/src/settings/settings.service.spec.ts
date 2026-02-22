import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SettingsService } from './settings.service';
import { PrismaService } from '../prisma/prisma.service';

describe('SettingsService', () => {
  let service: SettingsService;
  const prismaMock = {
    tenantSettings: {
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SettingsService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    service = module.get<SettingsService>(SettingsService);
  });

  it('returns existing tenant settings when present', async () => {
    const existing = { tenantId: 'tenant-1', slotMinutes: 15 };
    prismaMock.tenantSettings.findUnique.mockResolvedValue(existing);

    const result = await service.getOrCreateByTenant('tenant-1');

    expect(result).toBe(existing);
    expect(prismaMock.tenantSettings.create).not.toHaveBeenCalled();
  });

  it('creates default settings when tenant settings do not exist', async () => {
    const created = { tenantId: 'tenant-1', slotMinutes: 15 };
    prismaMock.tenantSettings.findUnique.mockResolvedValue(null);
    prismaMock.tenantSettings.create.mockResolvedValue(created);

    const result = await service.getOrCreateByTenant('tenant-1');

    expect(prismaMock.tenantSettings.create).toHaveBeenCalledWith({
      data: { tenantId: 'tenant-1' },
    });
    expect(result).toBe(created);
  });

  it('throws bad request when workday range is invalid', async () => {
    await expect(
      service.upsertByTenant('tenant-1', {
        workdayStartTime: '18:00',
        workdayEndTime: '08:00',
        slotMinutes: 15,
        agendaMode: 'CAPACITY',
        capacityMode: 'SLOTS',
        trackInventory: true,
        allowNegativeStock: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prismaMock.tenantSettings.upsert).not.toHaveBeenCalled();
  });

  it('upserts settings for tenant when payload is valid', async () => {
    const payload = {
      workdayStartTime: '08:00',
      workdayEndTime: '18:00',
      slotMinutes: 30,
      agendaMode: 'CAPACITY' as const,
      capacityMode: 'SLOTS' as const,
      defaultDailyCapacityMinutes: 480,
      trackInventory: true,
      allowNegativeStock: false,
    };
    prismaMock.tenantSettings.upsert.mockResolvedValue({
      tenantId: 'tenant-1',
      ...payload,
    });

    await service.upsertByTenant('tenant-1', payload);

    expect(prismaMock.tenantSettings.upsert).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1' },
      create: { tenantId: 'tenant-1', ...payload },
      update: payload,
    });
  });
});
