import { Role, WorkOrderStatus } from '@prisma/client';
import {
  DashboardService,
  WORKFLOW_ALERTS_SCAN_LIMIT,
} from './dashboard.service';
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
      mechanicLayout.items.find(
        (item) => item.widgetId === 'done-not-invoiced',
      ),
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

    expect(
      layout.items.some((item) => item.widgetId === 'unknown-widget'),
    ).toBe(false);
    expect(layout.items.map((item) => item.order)).toEqual(
      layout.items.map((_, index) => index),
    );
    expect(
      layout.items.find((item) => item.widgetId === 'low-stock'),
    ).toMatchObject({
      visible: false,
      size: 'L',
    });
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
      .spyOn(
        service as unknown as { loadWidgetData: jest.Mock },
        'loadWidgetData',
      )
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
      (
        service as unknown as { vehicleLabel: (e: object) => string | null }
      ).vehicleLabel(entity);

    it('sin ficha muestra matrícula · marca modelo temporales', () => {
      expect(
        label({
          vehiclePlateText: '9999ZZZ',
          vehicleBrandText: 'Seat',
          vehicleModelText: 'Ibiza',
          vehicle: null,
        }),
      ).toBe('9999ZZZ · Seat Ibiza');
    });

    it('con solo marca o solo modelo muestra lo que hay', () => {
      expect(
        label({
          vehiclePlateText: '9999ZZZ',
          vehicleBrandText: 'Seat',
          vehicle: null,
        }),
      ).toBe('9999ZZZ · Seat');
      expect(
        label({
          vehiclePlateText: '9999ZZZ',
          vehicleModelText: 'Ibiza',
          vehicle: null,
        }),
      ).toBe('9999ZZZ · Ibiza');
    });

    it('sin marca ni modelo temporales queda solo la matrícula', () => {
      expect(
        label({
          vehiclePlateText: '9999ZZZ',
          vehicleBrandText: ' ',
          vehicleModelText: null,
          vehicle: null,
        }),
      ).toBe('9999ZZZ');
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

  describe('workflow-alerts (T-0033)', () => {
    it('con layout guardado sin el widget queda oculto', () => {
      const layout = service.resolveLayout(Role.ADMIN, {
        version: 1,
        items: [{ widgetId: 'low-stock', visible: true, order: 0, size: 'M' }],
      });
      expect(
        layout.items.find((i) => i.widgetId === 'workflow-alerts')?.visible,
      ).toBe(false);
    });

    it('sin layout guardado es visible por defecto (recepción incluida)', () => {
      const layout = service.resolveLayout(Role.RECEPTIONIST, null);
      expect(
        layout.items.find((i) => i.widgetId === 'workflow-alerts')?.visible,
      ).toBe(true);
    });

    it('getWorkflowAlerts sin columnas con aviso devuelve vacío', async () => {
      const prisma = {
        workOrderColumn: { findMany: jest.fn().mockResolvedValue([]) },
        workOrder: { findMany: jest.fn() },
      };
      const s = new DashboardService(prisma as never);
      await expect(s.getWorkflowAlerts('t1')).resolves.toEqual({
        total: 0,
        items: [],
      });
      expect(prisma.workOrder.findMany).not.toHaveBeenCalled();
      expect(
        prisma.workOrderColumn.findMany.mock.calls[0][0].where.tenantId,
      ).toBe('t1');
    });

    it('getWorkflowAlerts filtra por tenant, ordena por exceso y limita a 8', async () => {
      const now = Date.now();
      const mk = (n: number, minutesAgo: number) => ({
        id: `wo-${n}`,
        internalNumber: `OT-${n}`,
        status: WorkOrderStatus.IN_PROGRESS,
        statusChangedAt: new Date(now - minutesAgo * 60_000),
        invoicedAt: null,
        vehiclePlateText: `TMP${n}`,
        title: `t${n}`,
        vehicle: n === 0 ? { plate: 'REAL0' } : null,
      });
      const orders = Array.from({ length: 10 }, (_, i) => mk(i, 100 + i * 10));
      const prisma = {
        workOrderColumn: {
          findMany: jest.fn().mockResolvedValue([
            {
              name: 'En curso',
              mappedStatus: WorkOrderStatus.IN_PROGRESS,
              alertAfterMinutes: 60,
            },
            {
              name: 'Entregada',
              mappedStatus: WorkOrderStatus.DELIVERED,
              alertAfterMinutes: 10,
            },
          ]),
        },
        workOrder: {
          findMany: jest.fn().mockResolvedValue(orders),
          count: jest.fn().mockResolvedValue(orders.length),
        },
      };
      const s = new DashboardService(prisma as never);
      const result = await s.getWorkflowAlerts('t1');

      const where = prisma.workOrder.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({ tenantId: 't1', invoicedAt: null });
      expect(where.OR).toHaveLength(1);
      expect(result.total).toBe(10);
      expect(result.items).toHaveLength(8);
      expect(result.items[0]).toMatchObject({
        id: 'wo-9',
        plate: 'TMP9',
        columnName: 'En curso',
        limitMinutes: 60,
        overdueMinutes: 130,
      });
      const overdue = result.items.map((i) => i.overdueMinutes);
      expect([...overdue].sort((a, b) => b - a)).toEqual(overdue);
      expect(result.items[7].plate).toBe('TMP2');
    });

    // T-0044: antes leía todas las OT pasadas de límite para enseñar 8 y contaba el total en memoria.
    it('getWorkflowAlerts con más OT que el tope lee solo el tope y cuenta el total aparte', async () => {
      const now = Date.now();
      const total = WORKFLOW_ALERTS_SCAN_LIMIT + 150;
      // Lo que devolvería la BD con `orderBy statusChangedAt asc` y `take`: las más antiguas primero.
      const all = Array.from({ length: total }, (_, i) => ({
        id: `wo-${i}`,
        internalNumber: `OT-${i}`,
        status: WorkOrderStatus.IN_PROGRESS,
        statusChangedAt: new Date(now - (10_000 - i) * 60_000),
        invoicedAt: null,
        vehiclePlateText: `TMP${i}`,
        title: `t${i}`,
        vehicle: null,
      }));
      const prisma = {
        workOrderColumn: {
          findMany: jest.fn().mockResolvedValue([
            {
              name: 'En curso',
              mappedStatus: WorkOrderStatus.IN_PROGRESS,
              alertAfterMinutes: 60,
            },
          ]),
        },
        workOrder: {
          findMany: jest.fn(({ take }: { take: number }) =>
            Promise.resolve(all.slice(0, take)),
          ),
          count: jest.fn().mockResolvedValue(total),
        },
      };
      const s = new DashboardService(prisma as never);
      const result = await s.getWorkflowAlerts('t1');

      const args = prisma.workOrder.findMany.mock.calls[0][0] as {
        where: unknown;
        orderBy: unknown;
        take: number;
      };
      expect(args.take).toBe(WORKFLOW_ALERTS_SCAN_LIMIT);
      expect(args.orderBy).toEqual([{ statusChangedAt: 'asc' }, { id: 'asc' }]);
      // El total sale de `count` con el mismo filtro (tenant incluido), no de lo leído.
      const countArgs = prisma.workOrder.count.mock.calls[0][0] as {
        where: unknown;
      };
      expect(countArgs.where).toEqual(args.where);
      expect(countArgs.where).toMatchObject({ tenantId: 't1' });
      expect(result.total).toBe(total);
      // El widget sigue igual: 8 OT, la más pasada de límite primero.
      expect(result.items).toHaveLength(8);
      expect(result.items[0].id).toBe('wo-0');
      expect(result.items.map((i) => i.id)).toEqual(
        Array.from({ length: 8 }, (_, i) => `wo-${i}`),
      );
    });
  });
});
