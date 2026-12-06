import { Logger } from '@nestjs/common';
import { PushController } from './push.controller';
import { readPushConfig } from './push-config';
import {
  ENABLED_ENV,
  VAPID,
  buildPush,
  makeConfig,
} from './testing/push-harness';
import { validKeys } from './testing/fake-push-prisma';

describe('configuración VAPID (D-257)', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => warn.mockRestore());

  it('con las tres variables válidas queda activado', () => {
    const cfg = makeConfig(ENABLED_ENV);
    expect(cfg.enabled).toBe(true);
    expect(cfg.vapidPublicKey).toBe(VAPID.publicKey);
    expect(warn).not.toHaveBeenCalled();
  });

  it('acepta un subject https', () => {
    expect(
      readPushConfig({
        ...ENABLED_ENV,
        WEB_PUSH_SUBJECT: 'https://soporte.example.test',
      }).enabled,
    ).toBe(true);
  });

  it.each([
    ['sin variables', {}],
    [
      'falta la privada',
      { ...ENABLED_ENV, WEB_PUSH_VAPID_PRIVATE_KEY: undefined },
    ],
    ['falta el subject', { ...ENABLED_ENV, WEB_PUSH_SUBJECT: '' }],
    [
      'subject sin esquema',
      { ...ENABLED_ENV, WEB_PUSH_SUBJECT: 'soporte@example.test' },
    ],
    [
      'subject http',
      { ...ENABLED_ENV, WEB_PUSH_SUBJECT: 'http://example.test' },
    ],
    [
      'pública que no decodifica',
      { ...ENABLED_ENV, WEB_PUSH_VAPID_PUBLIC_KEY: 'no es base64url!' },
    ],
    [
      'pública de otro tamaño',
      { ...ENABLED_ENV, WEB_PUSH_VAPID_PUBLIC_KEY: VAPID.privateKey },
    ],
    [
      'privada de otro tamaño',
      { ...ENABLED_ENV, WEB_PUSH_VAPID_PRIVATE_KEY: VAPID.publicKey },
    ],
    [
      'claves que no son pareja',
      { ...ENABLED_ENV, WEB_PUSH_VAPID_PUBLIC_KEY: validKeys().p256dh },
    ],
  ])('%s: desactivado, con un warn y sin valores', (_name, env) => {
    const cfg = makeConfig(env as Record<string, string>);
    expect(cfg.enabled).toBe(false);
    expect(cfg.vapidPublicKey).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    const text = String(warn.mock.calls[0][0]);
    expect(text).not.toContain(VAPID.privateKey);
    expect(text).not.toContain(VAPID.publicKey);
    expect(text).not.toContain('soporte@example.test');
  });

  it('desactivado: GET /push/config, 503 y cero llamadas a web-push', async () => {
    const t = buildPush({});
    const controller = new PushController(t.subscriptions, t.preferences);
    expect(controller.getConfig()).toEqual({
      enabled: false,
      vapidPublicKey: null,
    });
    t.db.addUser({ id: 'u1', tenantId: 't1', role: 'MECHANIC' });
    const dto = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/x',
      keys: validKeys(),
    };
    await expect(
      t.subscriptions.subscribe('t1', 'u1', dto, undefined),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Los avisos no están configurados en este servidor',
    });
    await expect(t.subscriptions.sendTest('t1', 'u1')).rejects.toMatchObject({
      status: 503,
    });
    t.push.enqueue({
      tenantId: 't1',
      kind: 'ASSISTANT_RESULT',
      recipientUserIds: ['u1'],
    });
    expect(t.push.mark()).toBe(0);
    await new Promise((r) => setImmediate(r));
    await t.sender.idle();
    expect(t.client.sendNotification).not.toHaveBeenCalled();
    expect(t.db.pushSubscription.rows).toHaveLength(0);
  });

  it('activado: GET /push/config devuelve la clave pública', () => {
    const t = buildPush();
    expect(t.subscriptions.getConfig()).toEqual({
      enabled: true,
      vapidPublicKey: VAPID.publicKey,
    });
  });
});
