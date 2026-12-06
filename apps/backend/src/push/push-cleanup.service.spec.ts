import { PushCleanupService } from './push-cleanup.service';
import { FakePushPrisma } from './testing/fake-push-prisma';

describe('PushCleanupService (§6.7)', () => {
  const NOW = new Date('2026-12-06T03:30:00Z');
  const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

  it('borra cruces de más de 90 días y suscripciones con ≥ 10 fallos y 30 días sin éxito', async () => {
    const db = new FakePushPrisma();
    db.workOrderStatusAlertPush.rows.push(
      { id: 'a-old', notifiedAt: ago(91) },
      { id: 'a-new', notifiedAt: ago(89) },
    );
    db.pushSubscription.rows.push(
      {
        id: 'dead',
        failureCount: 10,
        lastSuccessAt: ago(31),
        createdAt: ago(100),
      },
      {
        id: 'dead-never',
        failureCount: 12,
        lastSuccessAt: null,
        createdAt: ago(40),
      },
      {
        id: 'recent-ok',
        failureCount: 10,
        lastSuccessAt: ago(5),
        createdAt: ago(100),
      },
      {
        id: 'few-fails',
        failureCount: 9,
        lastSuccessAt: ago(60),
        createdAt: ago(100),
      },
      {
        id: 'new-never',
        failureCount: 10,
        lastSuccessAt: null,
        createdAt: ago(3),
      },
    );
    const out = await new PushCleanupService(db as any).cleanup(NOW);
    expect(out).toEqual({ alerts: 1, subscriptions: 2 });
    expect(db.workOrderStatusAlertPush.rows.map((r) => r.id)).toEqual([
      'a-new',
    ]);
    expect(db.pushSubscription.rows.map((r) => r.id).sort()).toEqual(
      ['few-fails', 'new-never', 'recent-ok'].sort(),
    );
  });
});
