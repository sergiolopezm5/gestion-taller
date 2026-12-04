import { Role } from '@prisma/client';
import { DashboardService } from './dashboard.service';
import { DashboardRangeDto } from './dto/get-dashboard-data-query.dto';

describe('DashboardService', () => {
  let service: DashboardService;

  beforeEach(() => {
    service = new DashboardService({} as never);
  });

  it('builds a role-aware default layout', () => {
    const adminLayout = service.resolveLayout(Role.ADMIN, null);
    const mechanicLayout = service.resolveLayout(Role.MECHANIC, null);

    expect(
      adminLayout.items.find((item) => item.widgetId === 'done-not-invoiced')
        ?.visible,
    ).toBe(true);
    expect(
      mechanicLayout.items.find((item) => item.widgetId === 'done-not-invoiced'),
    ).toBeUndefined();
    expect(
      mechanicLayout.items.find((item) => item.widgetId === 'my-active-timer')
        ?.visible,
    ).toBe(true);
  });

  it('drops unknown widgets and normalizes order', () => {
    const layout = service.resolveLayout(Role.ADMIN, {
      version: 1,
      items: [
        { widgetId: 'unknown-widget', visible: true, order: 0, size: 'L' },
        { widgetId: 'low-stock', visible: false, order: 12, size: 'L' },
        { widgetId: 'work-orders-summary', visible: true, order: 4, size: 'S' },
      ],
    });

    expect(layout.items.some((item) => item.widgetId === 'unknown-widget')).toBe(
      false,
    );
    expect(layout.items.map((item) => item.order)).toEqual(
      layout.items.map((_, index) => index),
    );
    expect(layout.items.find((item) => item.widgetId === 'low-stock')).toMatchObject(
      {
        visible: false,
        size: 'L',
      },
    );
  });

  it('uses default size when saved size is not supported by the widget', () => {
    const layout = service.resolveLayout(Role.ADMIN, {
      version: 1,
      items: [
        {
          widgetId: 'workflow-status',
          visible: true,
          order: 0,
          size: 'S',
        },
      ],
    });

    expect(
      layout.items.find((item) => item.widgetId === 'workflow-status')?.size,
    ).toBe('M');
  });

  it('does not load unauthorized requested widget data', async () => {
    const loader = jest
      .spyOn(service as unknown as { loadWidgetData: jest.Mock }, 'loadWidgetData')
      .mockResolvedValue({ ok: true });

    const result = await service.getData('tenant-1', 'user-1', Role.MECHANIC, {
      widgetIds: 'done-not-invoiced,my-active-timer',
      range: DashboardRangeDto.TODAY,
    });

    expect(Object.keys(result.widgets)).toEqual(['my-active-timer']);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader).toHaveBeenCalledWith(
      'tenant-1',
      'user-1',
      Role.MECHANIC,
      'my-active-timer',
      'today',
    );
  });

  describe('vehicleLabel (vehículo temporal, T-0029)', () => {
    const label = (entity: object) =>
      (service as unknown as { vehicleLabel: (e: object) => string | null }).vehicleLabel(entity);

    it('sin ficha muestra matrícula · marca modelo temporales', () => {
      expect(
        label({ vehiclePlateText: '9999ZZZ', vehicleBrandText: 'Seat', vehicleModelText: 'Ibiza', vehicle: null }),
      ).toBe('9999ZZZ · Seat Ibiza');
    });

    it('con solo marca o solo modelo muestra lo que hay', () => {
      expect(label({ vehiclePlateText: '9999ZZZ', vehicleBrandText: 'Seat', vehicle: null })).toBe('9999ZZZ · Seat');
      expect(label({ vehiclePlateText: '9999ZZZ', vehicleModelText: 'Ibiza', vehicle: null })).toBe('9999ZZZ · Ibiza');
    });

    it('sin marca ni modelo temporales queda solo la matrícula', () => {
      expect(label({ vehiclePlateText: '9999ZZZ', vehicleBrandText: ' ', vehicleModelText: null, vehicle: null })).toBe(
        '9999ZZZ',
      );
    });

    it('con ficha manda la ficha y se ignoran los textos temporales', () => {
      expect(
        label({
          vehiclePlateText: null,
          vehicleBrandText: 'Seat',
          vehicleModelText: 'Ibiza',
          vehicle: { plate: '1234BCD', brand: 'Ford', model: 'Focus' },
        }),
      ).toBe('1234BCD · Ford Focus');
    });
  });
});
