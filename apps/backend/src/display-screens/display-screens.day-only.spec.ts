import { UnauthorizedException } from '@nestjs/common';
import { DisplayScreensService } from './display-screens.service';

const arrivalWithoutTime = {
  appointmentId: 'apt-1',
  status: 'SCHEDULED',
  title: 'Revisión',
  jobs: [],
  notes: 'nota interna',
  startAt: null,
  plate: '1234ABC',
  vehicleLabel: 'Seat Ibiza',
  customerName: 'Pepe',
  customerPhone: '600000000',
  workOrderId: null,
  priority: null,
  isLate: false,
  slotIds: ['s1'],
  scheduledDate: '2026-12-07',
  timing: 'DAY_ONLY',
  durationMinutes: 120,
  mechanicName: 'Ana',
};

function setup(
  screen: Record<string, unknown> | null = {
    id: 'scr-1',
    tenantId: 't1',
    name: 'TV',
    theme: 'DARK',
    sizeInches: 55,
    revokedAt: null,
    lastSeenAt: new Date(),
  },
) {
  const prisma: any = {
    displayScreen: {
      findUnique: jest.fn().mockResolvedValue(screen),
      update: jest.fn(),
    },
    tenantBranding: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    tenantSettings: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ tvShowCustomerName: true, tvRotationSeconds: 10 }),
    },
  };
  const shopDay = {
    getDay: jest.fn().mockResolvedValue({
      date: '2026-12-07',
      arrivals: [
        {
          ...arrivalWithoutTime,
          appointmentId: 'con-hora',
          startAt: new Date('2026-12-07T09:00:00Z'),
        },
      ],
      arrivalsWithoutTime: [arrivalWithoutTime],
      vehicles: [],
    }),
  };
  return {
    prisma,
    shopDay,
    service: new DisplayScreensService(prisma, shopDay as any),
  };
}

describe('DisplayScreensService.getTodayForToken · citas sin hora', () => {
  it('pasa arrivalsWithoutTime sin teléfono ni notas y conserva el resto de campos', async () => {
    const { service } = setup();
    const result = await service.getTodayForToken('token-1');
    expect(result.day.arrivalsWithoutTime).toHaveLength(1);
    const [item] = result.day.arrivalsWithoutTime as any[];
    expect(item).not.toHaveProperty('customerPhone');
    expect(item).not.toHaveProperty('notes');
    expect(item).toMatchObject({
      appointmentId: 'apt-1',
      plate: '1234ABC',
      scheduledDate: '2026-12-07',
      timing: 'DAY_ONLY',
      durationMinutes: 120,
      mechanicName: 'Ana',
    });
  });

  it('las llegadas con hora siguen sin teléfono ni notas', async () => {
    const { service } = setup();
    const result = await service.getTodayForToken('token-2');
    const [item] = result.day.arrivals as any[];
    expect(item).not.toHaveProperty('customerPhone');
    expect(item).not.toHaveProperty('notes');
  });

  it('el JSON serializado no contiene el teléfono ni la nota en ningún sitio', async () => {
    const { service } = setup();
    const result = await service.getTodayForToken('token-3');
    const json = JSON.stringify(result);
    expect(json).not.toContain('600000000');
    expect(json).not.toContain('nota interna');
  });

  it('con un token revocado o desconocido no se consulta el día (401)', async () => {
    const { service, shopDay } = setup(null);
    await expect(service.getTodayForToken('token-4')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(shopDay.getDay).not.toHaveBeenCalled();
  });

  it('pide el día del tenant de la pantalla, no otro', async () => {
    const { service, shopDay } = setup();
    await service.getTodayForToken('token-5');
    expect(shopDay.getDay).toHaveBeenCalledWith(
      't1',
      undefined,
      expect.objectContaining({ anchor: 'work' }),
    );
  });
});
