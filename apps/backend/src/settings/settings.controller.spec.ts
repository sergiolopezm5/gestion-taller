import { Test, TestingModule } from '@nestjs/testing';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { BrandingService } from './branding.service';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

describe('SettingsController', () => {
  let controller: SettingsController;
  const serviceMock = {
    getOrCreateByTenant: jest.fn(),
    getAppearanceByTenant: jest.fn(),
    getLaborDefaultsByTenant: jest.fn(),
    upsertByTenant: jest.fn(),
  };

  const brandingMock = {
    getSummary: jest.fn(),
    uploadLogo: jest.fn(),
    deleteLogo: jest.fn(),
    updateShortName: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [SettingsController],
      providers: [
        {
          provide: SettingsService,
          useValue: serviceMock,
        },
        { provide: BrandingService, useValue: brandingMock },
      ],
    }).compile();

    controller = module.get<SettingsController>(SettingsController);
  });

  it('returns tenant settings for current tenant', async () => {
    const settings = { tenantId: 'tenant-1', slotMinutes: 15 };
    serviceMock.getOrCreateByTenant.mockResolvedValue(settings);

    const result = await controller.get('tenant-1');

    expect(serviceMock.getOrCreateByTenant).toHaveBeenCalledWith('tenant-1');
    expect(result).toBe(settings);
  });

  it('returns only the current tenant appearance', async () => {
    const appearance = {
      brandColor: '#2575FF',
      ctaColor: '#2575FF',
    };
    const branding = {
      appKey: 'a'.repeat(24),
      appName: 'Taller',
      appShortName: null,
      logoVersion: 0,
      hasLogo: false,
    };
    serviceMock.getAppearanceByTenant.mockResolvedValue(appearance);
    brandingMock.getSummary.mockResolvedValue(branding);

    const result = await controller.getAppearance('tenant-1');

    expect(serviceMock.getAppearanceByTenant).toHaveBeenCalledWith('tenant-1');
    expect(brandingMock.getSummary).toHaveBeenCalledWith('tenant-1');
    expect(result).toEqual({ ...appearance, branding });
  });

  it('allows every authenticated tenant role to read appearance only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, controller.getAppearance)).toEqual(
      [],
    );
    expect(Reflect.getMetadata(ROLES_KEY, SettingsController)).toEqual([
      'ADMIN',
    ]);
  });

  it('exposes the default labor rate read-only to the roles that add labor', async () => {
    serviceMock.getLaborDefaultsByTenant.mockResolvedValue({
      defaultLaborRate: '45.00',
    });

    const result = await controller.getLaborDefaults('tenant-1');

    expect(serviceMock.getLaborDefaultsByTenant).toHaveBeenCalledWith(
      'tenant-1',
    );
    expect(result).toEqual({ defaultLaborRate: '45.00' });
    expect(Reflect.getMetadata(ROLES_KEY, controller.getLaborDefaults)).toEqual(
      ['ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION'],
    );
    // El resto del controlador sigue siendo solo de ADMIN.
    expect(Reflect.getMetadata(ROLES_KEY, controller.get)).toBeUndefined();
    expect(Reflect.getMetadata(ROLES_KEY, SettingsController)).toEqual([
      'ADMIN',
    ]);
  });

  it('updates tenant settings for current tenant', async () => {
    const payload = {
      workdayStartTime: '08:00',
      workdayEndTime: '18:00',
      slotMinutes: 30,
      agendaMode: 'CAPACITY' as const,
      capacityMode: 'SLOTS' as const,
      trackInventory: true,
      allowNegativeStock: false,
    };
    const response = { tenantId: 'tenant-1', ...payload };
    serviceMock.upsertByTenant.mockResolvedValue(response);

    const result = await controller.update('tenant-1', payload);

    expect(serviceMock.upsertByTenant).toHaveBeenCalledWith(
      'tenant-1',
      payload,
    );
    expect(result).toBe(response);
  });
});
