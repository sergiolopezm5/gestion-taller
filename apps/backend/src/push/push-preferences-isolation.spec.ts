import { UnauthorizedException } from '@nestjs/common';
import { buildPush, ENABLED_ENV } from './testing/push-harness';

/** E-04 / T-0039: las preferencias de aviso no cruzan talleres. */
describe('PushPreferencesService: aislamiento entre talleres', () => {
  function setup() {
    const t = buildPush(ENABLED_ENV);
    t.db.addUser({ id: 'adminA', tenantId: 't1', role: 'ADMIN' });
    t.db.addUser({ id: 'adminB', tenantId: 't2', role: 'ADMIN' });
    return t;
  }

  it('lo que guarda el ADMIN del taller A no aparece en el taller B', async () => {
    const t = setup();
    await t.preferences.update('t1', 'adminA', [
      { kind: 'ASSISTANT_RESULT', enabled: false },
    ]);
    const b = await t.preferences.list('t2', 'adminB');
    expect(b.find((p) => p.kind === 'ASSISTANT_RESULT')?.enabled).toBe(true);
    const rows = t.db.userPushPreference.rows as Array<{
      tenantId: string;
      userId: string;
    }>;
    expect(
      rows.every((r) => r.tenantId === 't1' && r.userId === 'adminA'),
    ).toBe(true);
  });

  it('un JWT del taller A con el userId del taller B → 401 y no escribe ni lee nada', async () => {
    const t = setup();
    await expect(
      t.preferences.update('t1', 'adminB', [
        { kind: 'ASSISTANT_RESULT', enabled: false },
      ]),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(t.preferences.list('t1', 'adminB')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(t.db.userPushPreference.rows).toHaveLength(0);
  });
});
