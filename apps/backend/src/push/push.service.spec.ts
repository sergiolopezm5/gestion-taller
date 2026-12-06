import { CallHandler, ExecutionContext, Logger } from '@nestjs/common';
import { lastValueFrom, Observable, of, throwError } from 'rxjs';
import { PushFlushInterceptor } from './push-flush.interceptor';
import { pushContext } from './push-context';
import { validKeys } from './testing/fake-push-prisma';
import { buildPush, captureLogs, settle } from './testing/push-harness';

const UUID = '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b9c';
const UUID2 = '2a1c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b9c';

function seed() {
  const t = buildPush();
  const users = [
    { id: 'admin', tenantId: 't1', role: 'ADMIN' },
    { id: 'sa', tenantId: 't1', role: 'SUPERADMIN' },
    { id: 'rec', tenantId: 't1', role: 'RECEPTIONIST' },
    { id: 'mec', tenantId: 't1', role: 'MECHANIC' },
    { id: 'mec2', tenantId: 't1', role: 'MECHANIC' },
    { id: 'otro', tenantId: 't2', role: 'MECHANIC' },
  ];
  users.forEach((u, i) => {
    t.db.addUser(u);
    t.db.pushSubscription.rows.push({
      id: `s-${u.id}`,
      tenantId: u.tenantId,
      userId: u.id,
      endpoint: `https://fcm.googleapis.com/fcm/send/${u.id}`,
      endpointHost: 'fcm.googleapis.com',
      ...validKeys(i + 1),
    });
  });
  return t;
}

function http(user: any): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as any;
}

/** Simula un controlador: `handler` se ejecuta al suscribirse, como en Nest. */
function run(
  t: ReturnType<typeof seed>,
  user: any,
  handler: () => Promise<unknown>,
): Promise<unknown> {
  const interceptor = new PushFlushInterceptor(t.push);
  const next: CallHandler = {
    handle: () =>
      new Observable((s) => {
        handler().then(
          (v) => {
            s.next(v);
            s.complete();
          },
          (e) => s.error(e),
        );
      }),
  };
  return lastValueFrom(interceptor.intercept(http(user), next));
}

const sentTo = (t: ReturnType<typeof seed>) =>
  (t.client.sendNotification.mock.calls as any[]).map(
    ([sub]) => sub.endpoint.split('/').pop() as string,
  );
const payloads = (t: ReturnType<typeof seed>) =>
  (t.client.sendNotification.mock.calls as any[]).map(([, p]) => JSON.parse(p));

describe('PushFlushInterceptor + PushService (D-260)', () => {
  it('el controlador resuelve: tras el flush se envía, sin actor y por rol actual', async () => {
    const t = seed();
    await run(t, { tenantId: 't1', userId: 'admin' }, async () => {
      t.push.enqueue({
        tenantId: 't1',
        kind: 'ASSISTANT_APPROVAL_PENDING',
        recipientUserIds: ['admin', 'sa', 'rec', 'mec'],
      });
    });
    expect(t.client.sendNotification).not.toHaveBeenCalled(); // la respuesta no espera
    await settle(t.sender);
    // admin es el actor; rec y mec no son ADMIN/SA: solo sa
    expect(sentTo(t)).toEqual(['sa']);
    expect(payloads(t)[0]).toMatchObject({
      v: 1,
      kind: 'ASSISTANT_APPROVAL_PENDING',
      title: 'Asistente',
      body: 'Hay un borrador del asistente por aprobar',
      url: '/asistente/por-aprobar',
    });
  });

  it('el controlador lanza: no se envía nada', async () => {
    const t = seed();
    await expect(
      run(t, { tenantId: 't1', userId: 'admin' }, async () => {
        t.push.enqueue({
          tenantId: 't1',
          kind: 'ASSISTANT_RESULT',
          recipientUserIds: ['mec'],
        });
        throw new Error('falla después de encolar');
      }),
    ).rejects.toThrow();
    await settle(t.sender);
    expect(t.client.sendNotification).not.toHaveBeenCalled();
  });

  it('el controlador lanza: un evento tardío de esa petición tampoco se envía', async () => {
    const t = seed();
    let captured: ReturnType<typeof pushContext.getStore>;
    await expect(
      run(t, { tenantId: 't1', userId: 'admin' }, async () => {
        captured = pushContext.getStore();
        throw new Error('falla');
      }),
    ).rejects.toThrow();
    // Trabajo que siguiera tras la respuesta, en el contexto de la petición fallida.
    pushContext.run(captured!, () =>
      t.push.enqueue({
        tenantId: 't1',
        kind: 'ASSISTANT_RESULT',
        recipientUserIds: ['mec'],
      }),
    );
    await settle(t.sender);
    expect(t.client.sendNotification).not.toHaveBeenCalled();
  });

  it('evento de otro tenant: no se envía y queda un warn', async () => {
    const t = seed();
    const logs = captureLogs();
    try {
      await run(t, { tenantId: 't1', userId: 'admin' }, async () => {
        t.push.enqueue({
          tenantId: 't2',
          kind: 'ASSISTANT_RESULT',
          recipientUserIds: ['otro'],
        });
      });
      await settle(t.sender);
    } finally {
      logs.restore();
    }
    expect(t.client.sendNotification).not.toHaveBeenCalled();
    expect(logs.lines.some((l) => l.includes('descartados'))).toBe(true);
  });

  it('agrupa por destinatario y kind: N asignaciones → un aviso en plural', async () => {
    const t = seed();
    await run(t, { tenantId: 't1', userId: 'rec' }, async () => {
      for (const wo of [UUID, UUID2, UUID])
        t.push.enqueue({
          tenantId: 't1',
          kind: 'MECHANIC_ASSIGNMENT',
          recipientUserIds: ['mec'],
          target: { workOrderId: wo },
        });
      t.push.enqueue({
        tenantId: 't1',
        kind: 'MECHANIC_ASSIGNMENT',
        recipientUserIds: ['mec2'],
        target: { workOrderId: UUID },
      });
    });
    await settle(t.sender);
    expect(t.client.sendNotification).toHaveBeenCalledTimes(2);
    const byUser = Object.fromEntries(
      sentTo(t).map((u, i) => [u, payloads(t)[i]]),
    );
    expect(byUser.mec).toMatchObject({
      body: 'Tienes 3 trabajos nuevos asignados',
      url: '/workflow?view=today',
    });
    expect(byUser.mec2).toMatchObject({
      body: 'Tienes un trabajo nuevo asignado',
      url: `/work-orders/${UUID}`,
    });
    const [, , opts] = t.client.sendNotification.mock.calls[0] as any[];
    expect(opts).toMatchObject({
      topic: 'm1',
      urgency: 'high',
      TTL: 86400,
      timeout: 10000,
    });
    expect(opts).not.toHaveProperty('proxy');
  });

  it('preferencia desactivada o rol sin ese kind: no se envía', async () => {
    const t = seed();
    t.db.userPushPreference.rows.push({
      tenantId: 't1',
      userId: 'mec',
      kind: 'MECHANIC_ASSIGNMENT',
      enabled: false,
    });
    await run(t, { tenantId: 't1', userId: 'admin' }, async () => {
      t.push.enqueue({
        tenantId: 't1',
        kind: 'MECHANIC_ASSIGNMENT',
        recipientUserIds: ['mec', 'mec2', 'rec'],
      });
    });
    await settle(t.sender);
    expect(sentTo(t)).toEqual(['mec2']);
  });

  it('solo busca suscripciones del tenant de la petición', async () => {
    const t = seed();
    await run(t, { tenantId: 't1', userId: 'admin' }, async () => {
      t.push.enqueue({
        tenantId: 't1',
        kind: 'ASSISTANT_RESULT',
        recipientUserIds: ['otro'],
      });
    });
    await settle(t.sender);
    expect(t.client.sendNotification).not.toHaveBeenCalled();
    for (const [arg] of t.db.pushSubscription.findMany.mock.calls as any[])
      expect(arg.where.tenantId).toBe('t1');
  });

  it('mark y discardSince descartan lo encolado dentro de lo deshecho', async () => {
    const t = seed();
    await run(t, { tenantId: 't1', userId: 'admin' }, async () => {
      t.push.enqueue({
        tenantId: 't1',
        kind: 'ASSISTANT_RESULT',
        recipientUserIds: ['mec'],
      });
      const mark = t.push.mark();
      expect(mark).toBe(1);
      t.push.enqueue({
        tenantId: 't1',
        kind: 'ASSISTANT_RESULT',
        recipientUserIds: ['mec2'],
      });
      t.push.enqueue({
        tenantId: 't1',
        kind: 'ASSISTANT_RESULT',
        recipientUserIds: ['rec'],
      });
      t.push.discardSince(mark);
      expect(t.push.mark()).toBe(1);
    });
    await settle(t.sender);
    expect(sentTo(t)).toEqual(['mec']);
  });

  it('mark/discardSince sin contexto no hacen nada', () => {
    const t = seed();
    expect(t.push.mark()).toBe(0);
    expect(() => t.push.discardSince(0)).not.toThrow();
  });

  it('sin contexto (cron) va directo a la cola y sin actor', async () => {
    const t = seed();
    t.push.enqueue({
      tenantId: 't1',
      kind: 'STATUS_TIME_ALERT',
      recipientUserIds: ['admin', 'rec', 'mec'],
      target: { workOrderId: UUID },
    });
    await settle(t.sender);
    expect(sentTo(t).sort()).toEqual(['admin', 'rec']);
    expect(payloads(t)[0]).toMatchObject({
      title: 'Alerta de tiempo',
      url: `/work-orders/${UUID}`,
    });
  });

  it('el envío no bloquea la respuesta: con un web-push de 5 s la petición responde antes', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    try {
      const t = seed();
      t.client.sendNotification.mockImplementation(
        () =>
          new Promise((r) => setTimeout(() => r({ statusCode: 201 }), 5000)),
      );
      let done = false;
      const request = run(t, { tenantId: 't1', userId: 'admin' }, async () => {
        t.push.enqueue({
          tenantId: 't1',
          kind: 'ASSISTANT_RESULT',
          recipientUserIds: ['mec'],
        });
      }).then(() => (done = true));
      await request;
      expect(done).toBe(true);
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      expect(t.client.sendNotification).toHaveBeenCalledTimes(1); // sigue en vuelo
      await jest.advanceTimersByTimeAsync(5000);
      await t.sender.idle();
    } finally {
      jest.useRealTimers();
    }
  });

  it('el contexto es por petición: dos peticiones concurrentes no mezclan eventos', async () => {
    const t = seed();
    const gate = new Promise<void>((r) => setTimeout(r, 5));
    await Promise.all([
      run(t, { tenantId: 't1', userId: 'admin' }, async () => {
        t.push.enqueue({
          tenantId: 't1',
          kind: 'ASSISTANT_RESULT',
          recipientUserIds: ['mec'],
        });
        await gate;
        expect(pushContext.getStore()?.actorUserId).toBe('admin');
      }),
      run(t, { tenantId: 't1', userId: 'rec' }, async () => {
        await gate;
        t.push.enqueue({
          tenantId: 't1',
          kind: 'ASSISTANT_RESULT',
          recipientUserIds: ['mec2', 'rec'],
        });
      }),
    ]);
    await settle(t.sender);
    expect(sentTo(t).sort()).toEqual(['mec', 'mec2']);
  });

  it('AsyncLocalStorage queda fuera del interceptor', async () => {
    const t = seed();
    await run(t, { tenantId: 't1', userId: 'admin' }, async () => undefined);
    expect(pushContext.getStore()).toBeUndefined();
  });

  it('ningún error del envío llega a la petición', async () => {
    const t = seed();
    t.db.pushSubscription.findMany.mockRejectedValueOnce(
      new Error('BD caída https://fcm.googleapis.com/secreto'),
    );
    const logs = captureLogs();
    try {
      await expect(
        run(t, { tenantId: 't1', userId: 'admin' }, async () => {
          t.push.enqueue({
            tenantId: 't1',
            kind: 'ASSISTANT_RESULT',
            recipientUserIds: ['mec'],
          });
          return 'ok';
        }),
      ).resolves.toBe('ok');
      await settle(t.sender);
    } finally {
      logs.restore();
    }
    expect(logs.lines.join('\n')).not.toContain('secreto');
  });

  it('el payload cabe en 1 KB, lleva el icono genérico sin logo y el del taller con logo', async () => {
    const t = seed();
    t.push.enqueue({
      tenantId: 't1',
      kind: 'ASSISTANT_RESULT',
      recipientUserIds: ['mec'],
      target: { outcome: 'APPROVED' },
    });
    await settle(t.sender);
    const raw = (t.client.sendNotification.mock.calls[0] as any[])[1] as string;
    expect(Buffer.byteLength(raw)).toBeLessThanOrEqual(1024);
    expect(JSON.parse(raw)).toMatchObject({
      icon: '/icons/default-192.png',
      tag: 'assistant-result',
      body: 'Tu borrador del asistente se ha aprobado',
    });
    t.client.sendNotification.mockClear();
    t.db.tenantBranding.rows.push({
      tenantId: 't1',
      appKey: 'A'.repeat(24),
      logoVersion: 3,
      icon192Png: Buffer.from('x'),
    });
    t.push.enqueue({
      tenantId: 't1',
      kind: 'ASSISTANT_RESULT',
      recipientUserIds: ['mec'],
    });
    await settle(t.sender);
    expect(
      JSON.parse((t.client.sendNotification.mock.calls[0] as any[])[1]).icon,
    ).toBe(`/api/public/pwa/${'A'.repeat(24)}/icons/icon-192.png?v=3`);
  });
});

describe('PushService con push desactivado', () => {
  it('enqueue no guarda nada ni consulta la BD', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const t = buildPush({});
    await run(t as any, { tenantId: 't1', userId: 'x' }, async () => {
      t.push.enqueue({
        tenantId: 't1',
        kind: 'ASSISTANT_RESULT',
        recipientUserIds: ['u'],
      });
      expect(t.push.mark()).toBe(0);
    });
    await new Promise((r) => setImmediate(r));
    warn.mockRestore();
    expect(t.db.user.findMany).not.toHaveBeenCalled();
    expect(t.client.sendNotification).not.toHaveBeenCalled();
  });
});

// `of`/`throwError` se usan para dejar claro que el interceptor es transparente con el resultado.
describe('PushFlushInterceptor es transparente', () => {
  it('devuelve el valor y propaga el error del controlador', async () => {
    const t = seed();
    const i = new PushFlushInterceptor(t.push);
    await expect(
      lastValueFrom(
        i.intercept(http({ tenantId: 't1', userId: 'a' }), {
          handle: () => of(42),
        }),
      ),
    ).resolves.toBe(42);
    await expect(
      lastValueFrom(
        i.intercept(http({ tenantId: 't1', userId: 'a' }), {
          handle: () => throwError(() => new Error('x')),
        }),
      ),
    ).rejects.toThrow('x');
  });
});
