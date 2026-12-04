import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
    expect(prismaMock.tenantSettings.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 'tenant-1' } }),
    );
    expect(prismaMock.tenantSettings.create).not.toHaveBeenCalled();
  });

  it('creates default settings when tenant settings do not exist', async () => {
    const created = { tenantId: 'tenant-1', slotMinutes: 15 };
    prismaMock.tenantSettings.findUnique.mockResolvedValue(null);
    prismaMock.tenantSettings.create.mockResolvedValue(created);

    const result = await service.getOrCreateByTenant('tenant-1');

    expect(prismaMock.tenantSettings.create).toHaveBeenCalledWith({
      select: expect.any(Object),
      data: { tenantId: 'tenant-1' },
    });
    expect(result).toBe(created);
  });

  it('gets only appearance settings scoped to the current tenant', async () => {
    const appearance = {
      brandColor: '#2575FF',
      ctaColor: '#2575FF',
    };
    prismaMock.tenantSettings.findUnique.mockResolvedValue(appearance);

    const result = await service.getAppearanceByTenant('tenant-1');

    expect(prismaMock.tenantSettings.findUnique).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1' },
      select: {
        brandColor: true,
        ctaColor: true,
      },
    });
    expect(result).toEqual(appearance);
  });

  it('returns the default labor rate of the current tenant as a decimal string', async () => {
    prismaMock.tenantSettings.findUnique.mockResolvedValue({
      defaultLaborRate: new Prisma.Decimal('45'),
    });

    const result = await service.getLaborDefaultsByTenant('tenant-1');

    expect(prismaMock.tenantSettings.findUnique).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1' },
      select: { defaultLaborRate: true },
    });
    expect(result).toEqual({ defaultLaborRate: '45.00' });
  });

  it('returns a null labor rate when none is set or there are no settings', async () => {
    prismaMock.tenantSettings.findUnique.mockResolvedValueOnce({
      defaultLaborRate: null,
    });
    await expect(service.getLaborDefaultsByTenant('tenant-1')).resolves.toEqual(
      { defaultLaborRate: null },
    );

    prismaMock.tenantSettings.findUnique.mockResolvedValueOnce(null);
    await expect(service.getLaborDefaultsByTenant('tenant-1')).resolves.toEqual(
      { defaultLaborRate: null },
    );
  });

  it('returns default appearance without writing when tenant settings do not exist', async () => {
    prismaMock.tenantSettings.findUnique.mockResolvedValue(null);

    await expect(service.getAppearanceByTenant('tenant-1')).resolves.toEqual({
      brandColor: '#2575FF',
      ctaColor: '#2575FF',
    });
    expect(prismaMock.tenantSettings.create).not.toHaveBeenCalled();
    expect(prismaMock.tenantSettings.upsert).not.toHaveBeenCalled();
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

  it.each([[45.5], [null]])(
    'persists defaultLaborRate %p for the current tenant only (null clears it)',
    async (rate) => {
      prismaMock.tenantSettings.upsert.mockResolvedValue({});

      await service.upsertByTenant('tenant-1', { defaultLaborRate: rate });

      const call = prismaMock.tenantSettings.upsert.mock.calls[0][0];
      expect(call.where).toEqual({ tenantId: 'tenant-1' });
      expect(call.update.defaultLaborRate).toBe(rate);
      expect(call.create).toMatchObject({
        tenantId: 'tenant-1',
        defaultLaborRate: rate,
      });
    },
  );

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
      select: expect.any(Object),
      where: { tenantId: 'tenant-1' },
      create: { tenantId: 'tenant-1', ...payload },
      update: payload,
    });
  });

  describe('claves cifradas fuera de la respuesta (SEC-27)', () => {
    const SECRET_FIELDS = [
      'aiApiKeyEncrypted',
      'aiApiKeyIv',
      'aiApiKeyAuthTag',
      'aiApiKeyPreview',
      'voiceSttApiKeyEncrypted',
      'voiceSttApiKeyIv',
      'voiceSttApiKeyAuthTag',
      'voiceSttApiKeyPreview',
    ];
    const expectPublicSelect = (arg: { select: Record<string, boolean> }) => {
      for (const f of SECRET_FIELDS) expect(arg.select[f]).toBeUndefined();
      expect(arg.select.tenantId).toBe(true);
      expect(arg.select.slotMinutes).toBe(true);
      expect(arg.select.aiProvider).toBe(true);
    };

    it('GET: findUnique y create piden un select sin las columnas secretas', async () => {
      prismaMock.tenantSettings.findUnique.mockResolvedValue(null);
      prismaMock.tenantSettings.create.mockResolvedValue({});
      await service.getOrCreateByTenant('tenant-1');
      expectPublicSelect(prismaMock.tenantSettings.findUnique.mock.calls[0][0]);
      expectPublicSelect(prismaMock.tenantSettings.create.mock.calls[0][0]);
    });

    it('PUT: upsert pide un select sin las columnas secretas', async () => {
      prismaMock.tenantSettings.upsert.mockResolvedValue({});
      await service.upsertByTenant('tenant-1', { slotMinutes: 30 });
      expectPublicSelect(prismaMock.tenantSettings.upsert.mock.calls[0][0]);
    });
  });

  it('normalizes appearance colors to uppercase before persisting them', async () => {
    const payload = {
      brandColor: '#abcdef',
      ctaColor: '#12abef',
    };
    prismaMock.tenantSettings.upsert.mockResolvedValue({
      tenantId: 'tenant-1',
      brandColor: '#ABCDEF',
      ctaColor: '#12ABEF',
    });

    await service.upsertByTenant('tenant-1', payload);

    expect(prismaMock.tenantSettings.upsert).toHaveBeenCalledWith({
      select: expect.any(Object),
      where: { tenantId: 'tenant-1' },
      create: {
        tenantId: 'tenant-1',
        brandColor: '#ABCDEF',
        ctaColor: '#12ABEF',
      },
      update: {
        brandColor: '#ABCDEF',
        ctaColor: '#12ABEF',
      },
    });
  });
});
