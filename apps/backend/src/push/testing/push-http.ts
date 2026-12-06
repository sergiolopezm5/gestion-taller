import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Observable } from 'rxjs';
import { lastValueFrom } from 'rxjs';
import { PushFlushInterceptor } from '../push-flush.interceptor';
import { PushService } from '../push.service';
import { validKeys } from './fake-push-prisma';
import { buildPush } from './push-harness';

/** Taller con un usuario por rol (y un segundo mecánico), cada uno con una suscripción. */
export function seedPushShop(tenantId = 't1') {
  const t = buildPush();
  const users = [
    { id: 'admin', role: 'ADMIN' },
    { id: 'sa', role: 'SUPERADMIN' },
    { id: 'rec', role: 'RECEPTIONIST' },
    { id: 'mec', role: 'MECHANIC' },
    { id: 'mec2', role: 'MECHANIC' },
  ];
  users.forEach((u, i) => {
    t.db.addUser({ ...u, tenantId });
    t.db.pushSubscription.rows.push({
      id: `s-${u.id}`,
      tenantId,
      userId: u.id,
      endpoint: `https://fcm.googleapis.com/fcm/send/${u.id}`,
      endpointHost: 'fcm.googleapis.com',
      ...validKeys(i + 1),
    });
  });
  return t;
}

/** Ejecuta `handler` como lo haría un controlador con el interceptor de avisos (D-260). */
export function runAsRequest<T>(
  push: PushService,
  user: { tenantId: string; userId: string },
  handler: () => Promise<T>,
): Promise<T> {
  const ctx = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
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
  return lastValueFrom(
    new PushFlushInterceptor(push).intercept(ctx, next),
  ) as Promise<T>;
}

/** Avisos enviados: usuario (por su endpoint) y payload. */
export function sentNotifications(client: {
  sendNotification: jest.Mock;
}): Array<{ userId: string; payload: any }> {
  return client.sendNotification.mock.calls.map((c: any[]) => ({
    userId: String(c[0].endpoint).split('/').pop() as string,
    payload: JSON.parse(c[1]),
  }));
}
