import { createHash } from 'crypto';
import { validKeys } from './testing/fake-push-prisma';
import { buildPush } from './testing/push-harness';

const EP = 'https://fcm.googleapis.com/fcm/send/device-1';
const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';
const UA_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36';

function setup() {
  const t = buildPush();
  t.db.addUser({ id: 'ua', tenantId: 't1', role: 'MECHANIC' });
  t.db.addUser({ id: 'ub', tenantId: 't2', role: 'ADMIN' });
  return t;
}

describe('PushSubscriptionsService.subscribe', () => {
  it('crea la suscripción con tenant y usuario del JWT y la etiqueta del User-Agent', async () => {
    const t = setup();
    const keys = validKeys();
    await expect(
      t.subscriptions.subscribe('t1', 'ua', { endpoint: EP, keys }, UA_ANDROID),
    ).resolves.toEqual({ ok: true });
    expect(t.db.pushSubscription.rows).toHaveLength(1);
    expect(t.db.pushSubscription.rows[0]).toMatchObject({
      tenantId: 't1',
      userId: 'ua',
      endpoint: EP,
      endpointHost: 'fcm.googleapis.com',
      deviceLabel: 'Android · Chrome',
      ...keys,
    });
  });

  it('usuario inexistente en el tenant (JWT vivo de un borrado) → 401', async () => {
    const t = setup();
    await expect(
      t.subscriptions.subscribe(
        't1',
        'ub',
        { endpoint: EP, keys: validKeys() },
        UA_WIN,
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(t.db.pushSubscription.rows).toHaveLength(0);
  });

  it('endpoint fuera de la lista blanca → 400', async () => {
    const t = setup();
    await expect(
      t.subscriptions.subscribe(
        't1',
        'ua',
        { endpoint: 'https://evil.example/x', keys: validKeys() },
        UA_WIN,
      ),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Servicio de avisos no admitido',
    });
  });

  it('mismo usuario: actualiza claves y etiqueta sin duplicar', async () => {
    const t = setup();
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: EP, keys: validKeys(1) },
      UA_ANDROID,
    );
    const keys2 = validKeys(2);
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: EP, keys: keys2 },
      UA_WIN,
    );
    expect(t.db.pushSubscription.rows).toHaveLength(1);
    expect(t.db.pushSubscription.rows[0]).toMatchObject({
      ...keys2,
      deviceLabel: 'Windows · Chrome',
    });
  });

  it('D-270: otro usuario de otro taller con las MISMAS claves reasigna y reinicia contadores', async () => {
    const t = setup();
    const keys = validKeys();
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: EP, keys },
      UA_ANDROID,
    );
    Object.assign(t.db.pushSubscription.rows[0], {
      failureCount: 4,
      lastSuccessAt: new Date('2026-12-01'),
    });
    await t.subscriptions.subscribe('t2', 'ub', { endpoint: EP, keys }, UA_WIN);
    expect(t.db.pushSubscription.rows).toHaveLength(1);
    expect(t.db.pushSubscription.rows[0]).toMatchObject({
      tenantId: 't2',
      userId: 'ub',
      failureCount: 0,
      lastSuccessAt: null,
      deviceLabel: 'Windows · Chrome',
    });
    // El nuevo dueño no hereda la fecha de alta del anterior (revisión de security).
    expect(
      (t.db.pushSubscription.rows[0].createdAt as Date).getTime(),
    ).toBeGreaterThan(new Date('2026-12-01').getTime());
  });

  it('SEC-38: guarda la forma canónica; una variante de escritura cae en la misma fila (y en D-270)', async () => {
    const t = setup();
    const keys = validKeys(1);
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: 'https://FCM.googleapis.com:443/fcm/send/device-1', keys },
      UA_ANDROID,
    );
    expect(t.db.pushSubscription.rows).toHaveLength(1);
    expect(t.db.pushSubscription.rows[0].endpoint).toBe(EP);
    // B no puede registrar el endpoint de A con sus propias claves escribiéndolo distinto.
    await expect(
      t.subscriptions.subscribe(
        't2',
        'ub',
        {
          endpoint: 'https://fcm.googleapis.com:443/fcm/send/device-1',
          keys: validKeys(2),
        },
        UA_WIN,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(t.db.pushSubscription.rows).toHaveLength(1);
    expect(t.db.pushSubscription.rows[0]).toMatchObject({
      userId: 'ua',
      ...keys,
    });
  });

  it('SEC-38: `https:host/x` (url.parse conectaría a localhost) → 400', async () => {
    const t = setup();
    await expect(
      t.subscriptions.subscribe(
        't1',
        'ua',
        { endpoint: 'https:fcm.googleapis.com/fcm/send/x', keys: validKeys() },
        UA_WIN,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(t.db.pushSubscription.rows).toHaveLength(0);
  });

  it('un aviso para A ya no llega a ese endpoint tras reasignarlo a B', async () => {
    const t = setup();
    const keys = validKeys();
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: EP, keys },
      UA_ANDROID,
    );
    await t.subscriptions.subscribe('t2', 'ub', { endpoint: EP, keys }, UA_WIN);
    t.db.addUser({ id: 'ua2', tenantId: 't1', role: 'MECHANIC' });
    await t.push.dispatch(
      [{ tenantId: 't1', kind: 'ASSISTANT_RESULT', recipientUserIds: ['ua'] }],
      't1',
      undefined,
    );
    await t.sender.idle();
    expect(t.client.sendNotification).not.toHaveBeenCalled();
  });

  it('D-270: CLAVES DISTINTAS → 409 y la fila de A queda intacta', async () => {
    const t = setup();
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: EP, keys: validKeys(1) },
      UA_ANDROID,
    );
    const before = { ...t.db.pushSubscription.rows[0] };
    await expect(
      t.subscriptions.subscribe(
        't2',
        'ub',
        { endpoint: EP, keys: validKeys(9) },
        UA_WIN,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(t.db.pushSubscription.rows).toHaveLength(1);
    expect(t.db.pushSubscription.rows[0]).toEqual(before);
  });

  it('carrera: si otro proceso crea la fila entre la lectura y la escritura, relee', async () => {
    const t = setup();
    const keys = validKeys();
    const realFind = t.db.pushSubscription.findUnique.getMockImplementation();
    t.db.pushSubscription.findUnique.mockImplementationOnce(async () => {
      // Parece que no existe, pero otro proceso la crea justo después.
      await t.db.pushSubscription.create({
        data: {
          tenantId: 't1',
          userId: 'ua',
          endpoint: EP,
          endpointHost: 'fcm.googleapis.com',
          ...keys,
        },
      });
      return null;
    });
    t.db.pushSubscription.findUnique.mockImplementation(realFind);
    await t.subscriptions.subscribe('t1', 'ua', { endpoint: EP, keys }, UA_WIN);
    expect(t.db.pushSubscription.rows).toHaveLength(1);
  });

  it('al pasar de 10 dispositivos borra los de updatedAt más antiguo', async () => {
    const t = setup();
    for (let i = 0; i < 10; i++)
      t.db.pushSubscription.rows.push({
        id: `old-${i}`,
        tenantId: 't1',
        userId: 'ua',
        endpoint: `https://fcm.googleapis.com/x/${i}`,
        updatedAt: new Date(2026, 0, 1 + i),
      });
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: EP, keys: validKeys() },
      UA_WIN,
    );
    const ids = t.db.pushSubscription.rows.map((r) => r.id);
    expect(ids).toHaveLength(10);
    expect(ids).not.toContain('old-0');
    expect(ids).toContain('old-1');
    expect(t.db.pushSubscription.rows.some((r) => r.endpoint === EP)).toBe(
      true,
    );
  });

  it('21 POST en un minuto → 429; pasado el minuto vuelve a admitir', async () => {
    let now = 1_000_000;
    const t = buildPush(undefined, () => now);
    t.db.addUser({ id: 'ua', tenantId: 't1', role: 'MECHANIC' });
    const call = () =>
      t.subscriptions.subscribe(
        't1',
        'ua',
        { endpoint: EP, keys: validKeys() },
        UA_WIN,
      );
    for (let i = 0; i < 20; i++) await call();
    await expect(call()).rejects.toMatchObject({ status: 429 });
    now += 61_000;
    await expect(call()).resolves.toEqual({ ok: true });
  });
});

describe('listado y borrado de dispositivos', () => {
  async function twoUsers() {
    const t = setup();
    t.db.addUser({ id: 'ua2', tenantId: 't1', role: 'MECHANIC' });
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: EP, keys: validKeys(1) },
      UA_ANDROID,
    );
    await t.subscriptions.subscribe(
      't1',
      'ua2',
      { endpoint: `${EP}-otro`, keys: validKeys(2) },
      UA_WIN,
    );
    await t.subscriptions.subscribe(
      't2',
      'ub',
      { endpoint: `${EP}-b`, keys: validKeys(3) },
      UA_WIN,
    );
    return t;
  }

  it('GET devuelve solo los del propio usuario, sin endpoint ni claves, y marca current por hash', async () => {
    const t = await twoUsers();
    const hash = createHash('sha256').update(EP).digest('hex');
    const list = await t.subscriptions.list('t1', 'ua', hash);
    expect(list).toHaveLength(1);
    expect(list[0].current).toBe(true);
    const json = JSON.stringify(list);
    for (const secret of [
      'endpoint',
      'p256dh',
      'auth',
      'googleapis',
      t.db.pushSubscription.rows[0].p256dh,
    ])
      expect(json).not.toContain(secret);
    expect((await t.subscriptions.list('t1', 'ua'))[0].current).toBe(false);
  });

  it('DELETE :id con el id de otro usuario o de otro taller → 404 y la fila sigue', async () => {
    const t = await twoUsers();
    const other = t.db.pushSubscription.rows.find((r) => r.userId === 'ua2').id;
    const otherTenant = t.db.pushSubscription.rows.find(
      (r) => r.userId === 'ub',
    ).id;
    await expect(
      t.subscriptions.removeOne('t1', 'ua', other),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      t.subscriptions.removeOne('t1', 'ua', otherTenant),
    ).rejects.toMatchObject({ status: 404 });
    expect(t.db.pushSubscription.rows).toHaveLength(3);
    const mine = t.db.pushSubscription.rows.find((r) => r.userId === 'ua').id;
    await expect(t.subscriptions.removeOne('t1', 'ua', mine)).resolves.toEqual({
      ok: true,
    });
    expect(t.db.pushSubscription.rows).toHaveLength(2);
  });

  it('DELETE all y DELETE por endpoint solo tocan lo propio; el segundo es idempotente', async () => {
    const t = await twoUsers();
    await t.subscriptions.unsubscribe('t1', 'ua', `${EP}-b`); // de otro taller: no borra
    expect(t.db.pushSubscription.rows).toHaveLength(3);
    await expect(t.subscriptions.unsubscribe('t1', 'ua', EP)).resolves.toEqual({
      ok: true,
    });
    await expect(t.subscriptions.unsubscribe('t1', 'ua', EP)).resolves.toEqual({
      ok: true,
    });
    await t.subscriptions.removeAll('t1', 'ua2');
    expect(t.db.pushSubscription.rows.map((r) => r.userId)).toEqual(['ub']);
  });
});

describe('POST /push/test', () => {
  it('encola un TEST por dispositivo del usuario (aunque sea el actor) y devuelve { sent }', async () => {
    const t = setup();
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: EP, keys: validKeys() },
      UA_WIN,
    );
    await t.subscriptions.subscribe(
      't1',
      'ua',
      { endpoint: `${EP}-2`, keys: validKeys(2) },
      UA_WIN,
    );
    await expect(t.subscriptions.sendTest('t1', 'ua')).resolves.toEqual({
      sent: 2,
    });
    await t.sender.idle();
    expect(t.client.sendNotification).toHaveBeenCalledTimes(2);
    const [, payload, opts] = t.client.sendNotification.mock.calls[0] as any[];
    expect(opts).toMatchObject({
      topic: 't1',
      TTL: 60,
      urgency: 'normal',
      timeout: 10000,
    });
    expect(JSON.parse(payload)).toMatchObject({
      v: 1,
      kind: 'TEST',
      url: '/cuenta/app',
    });
  });

  it('6 pruebas en un minuto → 429', async () => {
    const t = setup();
    for (let i = 0; i < 5; i++) await t.subscriptions.sendTest('t1', 'ua');
    await expect(t.subscriptions.sendTest('t1', 'ua')).rejects.toMatchObject({
      status: 429,
    });
  });
});

describe('PushPreferencesService', () => {
  it('lista solo los kind del rol y por defecto activados', async () => {
    const t = setup();
    expect(await t.preferences.list('t1', 'ua')).toEqual([
      { kind: 'ASSISTANT_RESULT', enabled: true },
      { kind: 'MECHANIC_ASSIGNMENT', enabled: true },
    ]);
  });

  it('PUT con un kind que no aplica al rol (ASSISTANT_APPROVAL_PENDING siendo MECHANIC) → 400', async () => {
    const t = setup();
    await expect(
      t.preferences.update('t1', 'ua', [
        { kind: 'ASSISTANT_APPROVAL_PENDING', enabled: false },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    expect(t.db.userPushPreference.rows).toHaveLength(0);
  });

  it('PUT de un usuario inexistente → 401; de uno válido guarda', async () => {
    const t = setup();
    await expect(
      t.preferences.update('t1', 'fantasma', [
        { kind: 'ASSISTANT_RESULT', enabled: false },
      ]),
    ).rejects.toMatchObject({ status: 401 });
    const out = await t.preferences.update('t1', 'ua', [
      { kind: 'ASSISTANT_RESULT', enabled: false },
    ]);
    expect(out[0]).toEqual({ kind: 'ASSISTANT_RESULT', enabled: false });
  });
});
