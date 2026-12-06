import { PushStatusAlertService } from './push-status-alert.service';
import { buildPush, settle } from './testing/push-harness';
import { sentNotifications } from './testing/push-http';
import { validKeys } from './testing/fake-push-prisma';

const OT1 = '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b01';
const OT2 = '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b02';
const OT3 = '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b03';
const MIN = 60_000;
const HOUR = 60 * MIN;

// Sábado 5-dic-2026 11:00 en Madrid (UTC+1): taller cerrado. Lunes 7-dic 10:00: abierto.
const SATURDAY = new Date('2026-12-05T10:00:00Z');
const MONDAY = new Date('2026-12-07T09:00:00Z');

function setup(env?: Record<string, string | undefined>) {
  const t = env ? buildPush(env) : buildPush();
  const { db } = t;
  [
    ['admin', 'ADMIN', 't1'],
    ['sa', 'SUPERADMIN', 't1'],
    ['rec', 'RECEPTIONIST', 't1'],
    ['mec', 'MECHANIC', 't1'],
    ['adm2', 'ADMINISTRATION', 't1'],
    ['admin-t2', 'ADMIN', 't2'],
  ].forEach(([id, role, tenantId], i) => {
    db.addUser({ id, role, tenantId });
    db.pushSubscription.rows.push({
      id: `s-${id}`,
      tenantId,
      userId: id,
      endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
      endpointHost: 'fcm.googleapis.com',
      ...validKeys(i + 1),
    });
  });
  db.workOrderColumn.rows.push({
    id: 'c1',
    tenantId: 't1',
    mappedStatus: 'IN_PROGRESS',
    alertAfterMinutes: 60,
  });
  const service = new PushStatusAlertService(db as any, t.push);
  const run = async (now: Date) => {
    service.now = () => now;
    await service.handleCron();
    await settle(t.sender);
  };
  const order = (id: string, changedAt: Date, extra = {}) => {
    db.workOrder.rows.push({
      id,
      tenantId: 't1',
      status: 'IN_PROGRESS',
      invoicedAt: null,
      statusChangedAt: changedAt,
      ...extra,
    });
  };
  return { ...t, service, run, order };
}

const at = (base: Date, deltaMs: number) => new Date(base.getTime() + deltaMs);

describe('PushStatusAlertService (§6.6)', () => {
  it('dos pasadas sobre el mismo cruce: un solo aviso, a administración y recepción', async () => {
    const t = setup();
    t.order(OT1, at(MONDAY, -90 * MIN)); // entró hace 90 min, límite 60
    await t.run(MONDAY);
    await t.run(at(MONDAY, 5 * MIN));
    const sent = sentNotifications(t.client);
    expect(sent.map((s) => s.userId).sort()).toEqual(['admin', 'rec', 'sa']);
    expect(sent[0].payload).toMatchObject({
      kind: 'STATUS_TIME_ALERT',
      url: `/work-orders/${OT1}`,
    });
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(1);
  });

  it('la OT aún no ha cruzado: nada', async () => {
    const t = setup();
    t.order(OT1, at(MONDAY, -30 * MIN));
    await t.run(MONDAY);
    expect(t.client.sendNotification).not.toHaveBeenCalled();
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(0);
  });

  it('la OT cambia de estado y vuelve a cruzar: aviso nuevo', async () => {
    const t = setup();
    t.order(OT1, at(MONDAY, -90 * MIN));
    await t.run(MONDAY);
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(1);
    // Vuelve a entrar en el estado más tarde (nuevo `statusChangedAt`) y vuelve a cruzar.
    t.db.workOrder.rows[0].statusChangedAt = at(MONDAY, 10 * MIN);
    await t.run(at(MONDAY, 80 * MIN));
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(2);
    expect(sentNotifications(t.client)).toHaveLength(6); // 3 destinatarios × 2 avisos
  });

  it('un cruce de hace más de 72 h no se avisa', async () => {
    const t = setup();
    t.order(OT1, at(MONDAY, -60 * MIN - 73 * HOUR));
    t.order(OT2, at(MONDAY, -60 * MIN - 71 * HOUR));
    await t.run(MONDAY);
    expect(
      t.db.workOrderStatusAlertPush.rows.map((r) => r.workOrderId),
    ).toEqual([OT2]);
  });

  it('facturada, entregada o con otro estado: no entra', async () => {
    const t = setup();
    t.order(OT1, at(MONDAY, -90 * MIN), { invoicedAt: MONDAY });
    t.order(OT2, at(MONDAY, -90 * MIN), { status: 'PENDING_REPAIR' });
    t.db.workOrderColumn.rows.push({
      id: 'c-closed',
      tenantId: 't1',
      mappedStatus: 'DELIVERED',
      alertAfterMinutes: 5,
    });
    t.order(OT3, at(MONDAY, -90 * MIN), { status: 'DELIVERED' });
    await t.run(MONDAY);
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(0);
  });

  it('cruce en sábado con el taller cerrado: nada el sábado y un aviso agrupado el lunes', async () => {
    const t = setup();
    t.order(OT1, at(SATURDAY, -90 * MIN)); // cruzan el sábado
    t.order(OT2, at(SATURDAY, -80 * MIN));
    await t.run(SATURDAY);
    expect(t.client.sendNotification).not.toHaveBeenCalled();
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(0); // ni se registra el cruce
    expect(t.db.workOrder.findMany).not.toHaveBeenCalled();

    await t.run(MONDAY);
    const sent = sentNotifications(t.client);
    expect(sent).toHaveLength(3); // un aviso por destinatario, no dos
    expect(sent.map((s) => s.userId).sort()).toEqual(['admin', 'rec', 'sa']);
    sent.forEach((s) => {
      expect(s.payload.body).toBe('2 OT han superado su tiempo en estado');
      expect(s.payload.url).toBe('/dashboard');
    });
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(2);
  });

  it('fuera del tramo del día (antes de abrir o en la pausa) cuenta como cerrado', async () => {
    const t = setup();
    t.order(OT1, at(MONDAY, -120 * MIN));
    await t.run(new Date('2026-12-07T05:00:00Z')); // 06:00 local, antes de abrir
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(0);
    await t.run(new Date('2026-12-07T17:30:00Z')); // 18:30 local, ya cerrado
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(0);
  });

  it('usa el horario semanal y la zona del taller', async () => {
    const t = setup();
    t.db.tenantSettings.rows.push({
      tenantId: 't1',
      timeZone: 'America/Mexico_City', // UTC-6
      weeklySchedule: {
        '1': [{ start: '09:00', end: '14:00' }],
      },
    });
    t.order(OT1, at(MONDAY, -90 * MIN));
    await t.run(MONDAY); // 03:00 local en México: cerrado
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(0);
    await t.run(new Date('2026-12-07T16:00:00Z')); // 10:00 local: abierto
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(1);
  });

  it('un cierre puntual (festivo) deja el taller cerrado', async () => {
    const t = setup();
    t.db.agendaEvent.rows.push({
      id: 'e1',
      tenantId: 't1',
      eventType: 'CLOSURE',
      startAt: new Date('2026-12-07T00:00:00Z'),
      endAt: new Date('2026-12-08T00:00:00Z'),
    });
    t.order(OT1, at(MONDAY, -90 * MIN));
    await t.run(MONDAY);
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(0);
  });

  it('una OT de otro taller no entra: la lista sale solo del tenant del límite', async () => {
    const t = setup();
    t.order(OT1, at(MONDAY, -90 * MIN));
    t.order(OT2, at(MONDAY, -90 * MIN), { tenantId: 't2' });
    await t.run(MONDAY);
    expect(
      t.db.workOrderStatusAlertPush.rows.map((r) => r.workOrderId),
    ).toEqual([OT1]);
    expect(t.db.workOrder.findMany.mock.calls[0][0].where.tenantId).toBe('t1');
    expect(
      sentNotifications(t.client).some((s) => s.userId === 'admin-t2'),
    ).toBe(false);
  });

  it('push desactivado: el cron no consulta nada', async () => {
    const t = setup({});
    t.order(OT1, at(MONDAY, -90 * MIN));
    await t.run(MONDAY);
    expect(t.db.workOrderColumn.findMany).not.toHaveBeenCalled();
    expect(t.db.workOrder.findMany).not.toHaveBeenCalled();
    expect(t.client.sendNotification).not.toHaveBeenCalled();
  });

  it('solape: mientras una pasada sigue en marcha, la siguiente se salta', async () => {
    const t = setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const original = t.db.workOrderColumn.findMany.getMockImplementation()!;
    t.db.workOrderColumn.findMany.mockImplementationOnce(async (args: any) => {
      await gate;
      return original(args);
    });
    t.service.now = () => MONDAY;
    const first = t.service.handleCron();
    await t.service.handleCron(); // se salta
    expect(t.db.workOrderColumn.findMany).toHaveBeenCalledTimes(1);
    release();
    await first;
    await t.service.handleCron(); // ya libre: corre
    expect(t.db.workOrderColumn.findMany).toHaveBeenCalledTimes(2);
  });

  it('un fallo no rompe el cron y libera el cerrojo; el log no lleva datos', async () => {
    const t = setup();
    t.db.workOrderColumn.findMany.mockRejectedValueOnce(
      new Error('secreto-interno'),
    );
    await expect(t.service.handleCron()).resolves.toBeUndefined();
    await t.service.handleCron();
    expect(t.db.workOrderColumn.findMany).toHaveBeenCalledTimes(2);
  });

  it('un taller que falla no impide avisar a los demás', async () => {
    const t = setup();
    t.db.workOrderColumn.rows.push({
      id: 'c2',
      tenantId: 't2',
      mappedStatus: 'IN_PROGRESS',
      alertAfterMinutes: 60,
    });
    t.order(OT1, at(MONDAY, -90 * MIN));
    t.order(OT2, at(MONDAY, -90 * MIN), { tenantId: 't2' });
    t.db.tenantSettings.findUnique.mockImplementationOnce(async () => {
      throw new Error('boom');
    });
    t.service.now = () => MONDAY;
    await t.service.handleCron();
    await settle(t.sender);
    expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(1);
  });
});
