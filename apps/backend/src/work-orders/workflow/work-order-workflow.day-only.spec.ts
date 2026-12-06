import { WorkOrderPriority, WorkOrderStatus } from '@prisma/client';
import { WorkOrderWorkflowService } from './work-order-workflow.service';

describe('WorkOrderWorkflowService.toCard · nextSlot con visitas sin hora', () => {
  const service = new WorkOrderWorkflowService({} as never, {} as never);
  const order = (workSlots: unknown[]) =>
    ({
      id: 'wo-1',
      internalNumber: 'OT-1',
      title: null,
      status: WorkOrderStatus.PENDING_REPAIR,
      priority: WorkOrderPriority.NORMAL,
      tags: [],
      tagColors: {},
      consent: null,
      workOrderServiceLabors: [],
      timeEntries: [],
      stagingAssignments: [],
      workSlots,
      _count: { purchaseRequestLines: 0 },
      customer: null,
      vehicle: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      statusChangedAt: new Date(),
    }) as never;
  const timed = (id: string, start: string) => ({
    id,
    label: id,
    startAt: new Date(start),
    endAt: new Date(new Date(start).getTime() + 3_600_000),
    scheduledDate: null,
    mechanic: null,
  });
  const dayOnly = (id: string, date: string) => ({
    id,
    label: id,
    startAt: null,
    endAt: null,
    scheduledDate: new Date(`${date}T00:00:00.000Z`),
    mechanic: { displayName: 'Ana', email: 'a@x' },
  });

  it('una visita sin hora más próxima que la que tiene hora es la siguiente, con su día', () => {
    const card = service.toCard(
      order([
        timed('con-hora', '2026-12-10T09:00:00Z'),
        dayOnly('sin-hora', '2026-12-08'),
      ]),
      new Map(),
      new Date(),
    );
    expect(card.nextSlot).toMatchObject({
      id: 'sin-hora',
      startAt: null,
      endAt: null,
      scheduledDate: '2026-12-08',
      mechanicName: 'Ana',
    });
  });

  it('con hora más próxima gana la de con hora y scheduledDate sale nulo', () => {
    const card = service.toCard(
      order([
        dayOnly('sin-hora', '2026-12-12'),
        timed('con-hora', '2026-12-10T09:00:00Z'),
      ]),
      new Map(),
      new Date(),
    );
    expect(card.nextSlot).toMatchObject({
      id: 'con-hora',
      scheduledDate: null,
    });
  });

  it('sin visitas no hay siguiente', () => {
    expect(
      service.toCard(order([]), new Map(), new Date()).nextSlot,
    ).toBeNull();
  });
});
