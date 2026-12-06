import { Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { PushConfig } from '../push-config';
import { PushRateLimiter } from '../push-rate-limiter.service';
import { PushSenderService } from '../push-sender.service';
import { PushPreferencesService } from '../push-preferences.service';
import { PushSubscriptionsService } from '../push-subscriptions.service';
import { PushService } from '../push.service';
import { FakePushPrisma } from './fake-push-prisma';

/** Par VAPID real (solo para validar el formato; nunca se envía nada). */
export const VAPID = webpush.generateVAPIDKeys();

export const ENABLED_ENV = {
  WEB_PUSH_VAPID_PUBLIC_KEY: VAPID.publicKey,
  WEB_PUSH_VAPID_PRIVATE_KEY: VAPID.privateKey,
  WEB_PUSH_SUBJECT: 'mailto:soporte@example.test',
};

export function makeConfig(env: Record<string, string | undefined>) {
  return new PushConfig({ get: (k: string) => env[k] } as any);
}

export function fakeClient() {
  return { sendNotification: jest.fn(async () => ({ statusCode: 201 })) };
}

/** Todo el módulo cableado con Prisma en memoria y `web-push` simulado. */
export function buildPush(
  env: Record<string, string | undefined> = ENABLED_ENV,
  clock: () => number = Date.now,
) {
  const db = new FakePushPrisma();
  const client = fakeClient();
  const config = makeConfig(env);
  const sender = new PushSenderService(db as any, config, client as any);
  const push = new PushService(db as any, config, sender);
  const limiter = new PushRateLimiter(clock);
  const subscriptions = new PushSubscriptionsService(
    db as any,
    config,
    limiter,
    push,
    sender,
  );
  const preferences = new PushPreferencesService(db as any);
  return {
    db,
    client,
    config,
    sender,
    push,
    limiter,
    subscriptions,
    preferences,
  };
}

/** Captura todo lo que escriben los `Logger` de Nest, para comprobar que no filtran secretos. */
export function captureLogs() {
  const lines: string[] = [];
  const push = (...args: unknown[]) => lines.push(args.map(String).join(' '));
  const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map(
    (m) => jest.spyOn(Logger.prototype, m).mockImplementation(push as any),
  );
  return {
    lines,
    restore: () => spies.forEach((s) => s.mockRestore()),
  };
}

/** Deja correr los `setImmediate` pendientes y vacía la cola de envío. */
export async function settle(sender: PushSenderService) {
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  await sender.idle();
}
