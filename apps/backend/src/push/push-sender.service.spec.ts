import { validKeys } from './testing/fake-push-prisma';
import { buildPush, captureLogs } from './testing/push-harness';
import * as https from 'https';
import { PushJob, PUSH_AGENT, PUSH_QUEUE_MAX } from './push-sender.service';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/TOKEN-SECRETO-123';
const KEYS = validKeys(5);

function setup() {
  const t = buildPush();
  t.db.pushSubscription.rows.push({
    id: 's1',
    tenantId: 't1',
    userId: 'u1',
    endpoint: ENDPOINT,
    endpointHost: 'fcm.googleapis.com',
    ...KEYS,
  });
  return t;
}

const job = (over: Partial<PushJob> = {}): PushJob => ({
  subscription: {
    id: 's1',
    tenantId: 't1',
    endpoint: ENDPOINT,
    ...KEYS,
  },
  kind: 'MECHANIC_ASSIGNMENT',
  payload: '{"v":1,"body":"CUERPO-SECRETO"}',
  ...over,
});

/** Error con la forma de `WebPushError`: lleva el endpoint y el cuerpo de la respuesta. */
function webPushError(statusCode: number) {
  return Object.assign(
    new Error(`Received unexpected response code ${ENDPOINT}`),
    {
      name: 'WebPushError',
      statusCode,
      body: `cuerpo con ${ENDPOINT}`,
      headers: { 'x-secreto': KEYS.auth },
      endpoint: ENDPOINT,
    },
  );
}

describe('PushSenderService (§6.5)', () => {
  it('201: lastSuccessAt y failureCount a 0', async () => {
    const t = setup();
    t.db.pushSubscription.rows[0].failureCount = 3;
    t.sender.enqueue([job()]);
    await t.sender.idle();
    expect(t.db.pushSubscription.rows[0].failureCount).toBe(0);
    expect(t.db.pushSubscription.rows[0].lastSuccessAt).toBeInstanceOf(Date);
  });

  it.each([404, 410, 403])('%i: se borra la suscripción', async (status) => {
    const t = setup();
    t.client.sendNotification.mockRejectedValueOnce(webPushError(status));
    t.sender.enqueue([job()]);
    await t.sender.idle();
    expect(t.db.pushSubscription.rows).toHaveLength(0);
  });

  it.each([400, 413, 429, 500, 503])(
    '%i: failureCount +1 y sigue la suscripción, sin reintento',
    async (status) => {
      const t = setup();
      t.client.sendNotification.mockRejectedValueOnce(webPushError(status));
      t.sender.enqueue([job()]);
      await t.sender.idle();
      expect(t.db.pushSubscription.rows).toHaveLength(1);
      expect(t.db.pushSubscription.rows[0].failureCount).toBe(1);
      expect(t.client.sendNotification).toHaveBeenCalledTimes(1);
    },
  );

  it('timeout o error de red (sin statusCode): failureCount +1', async () => {
    const t = setup();
    t.client.sendNotification.mockRejectedValueOnce(
      Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }),
    );
    t.sender.enqueue([job()]);
    await t.sender.idle();
    expect(t.db.pushSubscription.rows[0].failureCount).toBe(1);
  });

  it('envía con TTL, urgency, timeout y topic de §6.1 y sin proxy ni opciones de TLS', async () => {
    const t = setup();
    const cases: Array<[PushJob['kind'], string, number, string]> = [
      ['ASSISTANT_APPROVAL_PENDING', 'a1', 86400, 'normal'],
      ['ASSISTANT_RESULT', 'a2', 86400, 'normal'],
      ['MECHANIC_ASSIGNMENT', 'm1', 86400, 'high'],
      ['STATUS_TIME_ALERT', 's1', 3600, 'normal'],
      ['TEST', 't1', 60, 'normal'],
    ];
    t.sender.enqueue(cases.map(([kind]) => job({ kind })));
    await t.sender.idle();
    const calls = t.client.sendNotification.mock.calls as any[];
    expect(calls).toHaveLength(5);
    for (const [kind, topic, ttl, urgency] of cases) {
      const opts = calls.find((_, i) => cases[i][0] === kind)[2];
      expect(opts).toMatchObject({ topic, TTL: ttl, urgency, timeout: 10000 });
    }
    for (const [sub, , opts] of calls) {
      expect(Object.keys(opts).sort()).toEqual(
        ['TTL', 'agent', 'timeout', 'topic', 'urgency', 'vapidDetails'].sort(),
      );
      // SEC-38 (T-0039): agente propio, nunca el global (que con NODE_USE_ENV_PROXY usa el proxy).
      expect(opts.agent).toBeInstanceOf(https.Agent);
      expect(opts.agent).not.toBe(https.globalAgent);
      expect(opts.agent).toBe(PUSH_AGENT);
      expect(sub.endpoint).toBe(ENDPOINT);
    }
  });

  it('vuelve a comprobar la lista blanca antes de enviar: no sale y se borra', async () => {
    const t = setup();
    const evil = 'https://169.254.169.254/latest/meta-data';
    t.db.pushSubscription.rows[0].endpoint = evil;
    t.sender.enqueue([
      job({
        subscription: { id: 's1', tenantId: 't1', endpoint: evil, ...KEYS },
      }),
    ]);
    await t.sender.idle();
    expect(t.client.sendNotification).not.toHaveBeenCalled();
    expect(t.db.pushSubscription.rows).toHaveLength(0);
  });

  it('SEC-38: una fila guardada fuera de forma canónica (`https:host/…`) no sale y se borra', async () => {
    const t = setup();
    const odd = 'https:fcm.googleapis.com/fcm/send/x';
    t.db.pushSubscription.rows[0].endpoint = odd;
    t.sender.enqueue([
      job({
        subscription: { id: 's1', tenantId: 't1', endpoint: odd, ...KEYS },
      }),
    ]);
    await t.sender.idle();
    expect(t.client.sendNotification).not.toHaveBeenCalled();
    expect(t.db.pushSubscription.rows).toHaveLength(0);
  });

  it(`la cola tiene tope (${PUSH_QUEUE_MAX}): lo que sobra se descarta con un warn sin datos`, async () => {
    const t = setup();
    const logs = captureLogs();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    t.client.sendNotification.mockImplementation(async () => {
      await gate;
      return { statusCode: 201 };
    });
    t.sender.enqueue(Array.from({ length: PUSH_QUEUE_MAX + 10 }, () => job()));
    release();
    await t.sender.idle();
    expect(t.client.sendNotification).toHaveBeenCalledTimes(PUSH_QUEUE_MAX);
    const lines = logs.lines.join('\n');
    logs.restore();
    expect(lines).toContain('10 avisos descartados');
    expect(lines).not.toContain(ENDPOINT);
  });

  it('concurrencia máxima 4', async () => {
    const t = setup();
    let active = 0;
    let peak = 0;
    t.client.sendNotification.mockImplementation(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return { statusCode: 201 };
    });
    t.sender.enqueue(Array.from({ length: 12 }, () => job()));
    await t.sender.idle();
    expect(t.client.sendNotification).toHaveBeenCalledTimes(12);
    expect(peak).toBe(4);
  });

  it('con push desactivado no encola', async () => {
    const t = buildPush({});
    t.sender.enqueue([job()]);
    await t.sender.idle();
    expect(t.client.sendNotification).not.toHaveBeenCalled();
  });

  it.each([404, 410, 403, 400, 413, 429, 500, undefined])(
    'ningún log contiene endpoint, claves, payload ni el WebPushError (status %s)',
    async (status) => {
      const t = setup();
      const logs = captureLogs();
      try {
        t.client.sendNotification.mockRejectedValueOnce(
          status ? webPushError(status) : new Error(`timeout ${ENDPOINT}`),
        );
        t.sender.enqueue([job()]);
        await t.sender.idle();
      } finally {
        logs.restore();
      }
      const text = logs.lines.join('\n');
      expect(text).not.toContain('TOKEN-SECRETO');
      expect(text).not.toContain(ENDPOINT);
      expect(text).not.toContain(KEYS.p256dh);
      expect(text).not.toContain(KEYS.auth);
      expect(text).not.toContain('CUERPO-SECRETO');
      expect(text).not.toContain('WebPushError');
      expect(text).not.toContain('x-secreto');
      if (status) expect(text).toContain('fcm.googleapis.com');
    },
  );

  it('un error al actualizar la BD no se propaga ni filtra datos', async () => {
    const t = setup();
    t.db.pushSubscription.updateMany.mockRejectedValueOnce(
      new Error(`fallo con ${ENDPOINT}`),
    );
    const logs = captureLogs();
    try {
      t.sender.enqueue([job()]);
      await t.sender.idle();
    } finally {
      logs.restore();
    }
    expect(logs.lines.join('\n')).not.toContain('TOKEN-SECRETO');
  });
});
