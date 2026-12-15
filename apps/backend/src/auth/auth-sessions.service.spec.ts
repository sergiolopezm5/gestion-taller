import { UnauthorizedException } from '@nestjs/common';
import {
  AuthSessionsService,
  REFRESH_GRACE_MS,
  hashRefreshToken,
} from './auth-sessions.service';
import { SessionConfig } from './session-config';
import { createFakeAuthSessionsPrisma } from '../testing/fake-auth-sessions-prisma';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const UA = 'Mozilla/5.0 (Test)';

const config: SessionConfig = {
  idleTtlMs: 7 * DAY,
  rememberTtlMs: 30 * DAY,
  appTtlMs: 90 * DAY,
  absoluteTtlMs: 365 * DAY,
  cookieSecure: 'auto',
  cookiePath: '/auth',
};

describe('AuthSessionsService', () => {
  let fake: ReturnType<typeof createFakeAuthSessionsPrisma>;
  let service: AuthSessionsService;
  let clock: number;

  const user = { id: 'u1', tenantId: 't1', tokenVersion: 0 };

  beforeEach(() => {
    fake = createFakeAuthSessionsPrisma();
    fake.users.set('u1', { ...user, role: 'ADMIN' });
    fake.users.set('u2', {
      id: 'u2',
      tenantId: 't2',
      role: 'ADMIN',
      tokenVersion: 0,
    });
    service = new AuthSessionsService(fake.prisma as never, config);
    clock = Date.parse('2026-12-13T10:00:00Z');
    service.now = () => new Date(clock);
    jest.spyOn(service['logger'], 'warn').mockImplementation();
    jest.spyOn(service['logger'], 'log').mockImplementation();
  });

  const family = (id: string) =>
    [...fake.sessions.values()].filter((s) => s.familyId === id);
  const live = () =>
    [...fake.sessions.values()].filter((s) => !s.rotatedAt && !s.revokedAt);
  const rejects = (p: Promise<unknown>) =>
    expect(p).rejects.toBeInstanceOf(UnauthorizedException);

  describe('issue', () => {
    it('guarda solo el hash y devuelve un token de 43 caracteres', async () => {
      const out = await service.issue(user, { userAgent: UA });
      expect(out.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const [row] = [...fake.sessions.values()];
      expect(row.tokenHash).toBe(hashRefreshToken(out.refreshToken));
      expect(JSON.stringify(row)).not.toContain(out.refreshToken);
      expect(row).toMatchObject({
        tenantId: 't1',
        userId: 'u1',
        userAgent: UA,
      });
    });

    it.each([
      ['sin casilla: 7 d y cookie persistente', {}, 7 * DAY, 7 * 86400],
      ['rememberMe', { rememberMe: true }, 30 * DAY, 30 * 86400],
      ['isApp', { isApp: true }, 90 * DAY, 90 * 86400],
      [
        'isApp y rememberMe',
        { isApp: true, rememberMe: true },
        90 * DAY,
        90 * 86400,
      ],
    ])('TTL y Max-Age: %s', async (_n, opts, ttl, maxAge) => {
      const out = await service.issue(user, opts);
      expect(out.expiresAt.getTime()).toBe(clock + ttl);
      expect(out.maxAgeSeconds).toBe(maxAge);
    });

    it('recorta el user-agent a 512 caracteres', async () => {
      await service.issue(user, { userAgent: 'a'.repeat(900) });
      expect([...fake.sessions.values()][0].userAgent).toHaveLength(512);
    });

    it('el tope absoluto limita la caducidad', async () => {
      const short = new AuthSessionsService(fake.prisma as never, {
        ...config,
        absoluteTtlMs: 2 * HOUR,
      });
      short.now = service.now;
      const out = await short.issue(user, { rememberMe: true });
      expect(out.expiresAt.getTime()).toBe(clock + 2 * HOUR);
    });
  });

  describe('rotate', () => {
    it('rota: el sucesor queda en la misma familia y el padre marcado', async () => {
      const first = await service.issue(user, {
        rememberMe: true,
        userAgent: UA,
      });
      clock += HOUR;
      const out = await service.rotate(first.refreshToken, { userAgent: UA });
      expect(out.refreshToken).not.toBe(first.refreshToken);
      expect(out.user).toMatchObject({
        id: 'u1',
        tenantId: 't1',
        role: 'ADMIN',
      });
      const rows = [...fake.sessions.values()];
      expect(rows).toHaveLength(2);
      const [parent, child] = rows;
      expect(parent.rotatedAt).toEqual(new Date(clock));
      expect(parent.replacedById).toBe(child.id);
      expect(child).toMatchObject({
        familyId: parent.familyId,
        rememberMe: true,
        absoluteExpiresAt: parent.absoluteExpiresAt,
      });
      expect(out.maxAgeSeconds).toBe(30 * 86400);
    });

    it('la caducidad se desliza con el uso pero no pasa del tope absoluto', async () => {
      const short = new AuthSessionsService(fake.prisma as never, {
        ...config,
        absoluteTtlMs: 20 * HOUR,
      });
      short.now = service.now;
      const first = await short.issue(user);
      clock += 11 * HOUR;
      const second = await short.rotate(first.refreshToken, {});
      expect(second.expiresAt.getTime()).toBe(clock + 9 * HOUR); // tope: 20 h desde el inicio
      clock += 8 * HOUR;
      const third = await short.rotate(second.refreshToken, {});
      expect(third.expiresAt.getTime()).toBe(
        Date.parse('2026-12-13T10:00:00Z') + 20 * HOUR,
      );
    });

    it.each(['', 'abc', 'x'.repeat(43), 'a'.repeat(44)])(
      'rechaza un token inexistente o con mal formato (%p)',
      async (raw) => {
        await rejects(service.rotate(raw, {}));
      },
    );

    it('caduca por inactividad: 401 sin revocar', async () => {
      const first = await service.issue(user);
      clock += 7 * DAY + 1;
      await rejects(service.rotate(first.refreshToken, {}));
      expect(live()).toHaveLength(1);
    });

    it('caduca por el tope absoluto aunque se use', async () => {
      const short = new AuthSessionsService(fake.prisma as never, {
        ...config,
        absoluteTtlMs: 5 * HOUR,
      });
      short.now = service.now;
      const first = await short.issue(user);
      clock += 5 * HOUR;
      await rejects(short.rotate(first.refreshToken, {}));
    });

    it('un refresh ya rotado fuera de la gracia revoca toda la familia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      const second = await service.rotate(first.refreshToken, {
        userAgent: UA,
      });
      clock += REFRESH_GRACE_MS + 1;
      await rejects(service.rotate(first.refreshToken, { userAgent: UA }));
      const rows = family([...fake.sessions.values()][0].familyId);
      expect(rows.every((r) => r.revokedAt)).toBe(true);
      // el sucesor legítimo también deja de valer
      await rejects(service.rotate(second.refreshToken, { userAgent: UA }));
    });

    it('revocar es idempotente y un refresh revocado da 401', async () => {
      const first = await service.issue(user);
      await service.revokeFamily(first.refreshToken);
      await service.revokeFamily(first.refreshToken);
      await rejects(service.rotate(first.refreshToken, {}));
    });

    it('logout: el refresh viejo y el vigente dan 401', async () => {
      const first = await service.issue(user, { userAgent: UA });
      const second = await service.rotate(first.refreshToken, {
        userAgent: UA,
      });
      await service.revokeFamily(second.refreshToken);
      await rejects(service.rotate(second.refreshToken, { userAgent: UA }));
      await rejects(service.rotate(first.refreshToken, { userAgent: UA }));
    });

    it('revokeFamily ignora tokens inexistentes o mal formados', async () => {
      await expect(service.revokeFamily('nope')).resolves.toBeUndefined();
      await expect(
        service.revokeFamily('a'.repeat(43)),
      ).resolves.toBeUndefined();
    });

    it('cambio de tokenVersion: 401 y familia revocada', async () => {
      const first = await service.issue(user);
      fake.users.get('u1')!.tokenVersion = 1;
      await rejects(service.rotate(first.refreshToken, {}));
      expect(live()).toHaveLength(0);
      expect([...fake.sessions.values()][0].revokedAt).not.toBeNull();
    });

    it('usuario borrado: 401 y familia revocada', async () => {
      const first = await service.issue(user);
      fake.users.delete('u1');
      await rejects(service.rotate(first.refreshToken, {}));
      expect(live()).toHaveLength(0);
    });

    it('usuario de otro taller: 401 y familia revocada', async () => {
      const first = await service.issue({ ...user, id: 'u2' });
      // la sesión dice t1 pero el usuario u2 es de t2
      await rejects(service.rotate(first.refreshToken, {}));
      expect(live()).toHaveLength(0);
    });
  });

  describe('margen de gracia', () => {
    it('dentro de la gracia y con el mismo UA reemite un sucesor, una sola vez', async () => {
      const first = await service.issue(user, { userAgent: UA });
      const second = await service.rotate(first.refreshToken, {
        userAgent: UA,
      });
      clock += 3000;
      const third = await service.rotate(first.refreshToken, { userAgent: UA });
      expect(third.refreshToken).not.toBe(second.refreshToken);
      const rows = [...fake.sessions.values()];
      expect(rows).toHaveLength(3);
      const revoked = rows.filter((r) => r.revokedAt);
      expect(revoked.map((r) => r.tokenHash)).toEqual([
        hashRefreshToken(second.refreshToken),
      ]);
      expect(live()).toHaveLength(1);
      expect(rows[0].graceUsedAt).not.toBeNull();
      expect(rows[0].replacedById).toBe(rows[2].id);

      // el sucesor S' funciona con normalidad
      const fourth = await service.rotate(third.refreshToken, {
        userAgent: UA,
      });
      expect(fourth.refreshToken).toBeTruthy();

      // segunda vez con el mismo padre: ya no hay gracia → familia revocada
      await rejects(service.rotate(first.refreshToken, { userAgent: UA }));
      expect(live()).toHaveLength(0);
    });

    it('con otro user-agent revoca la familia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      await rejects(
        service.rotate(first.refreshToken, { userAgent: 'Otro/1.0' }),
      );
      expect(live()).toHaveLength(0);
    });

    it('si el sucesor ya se usó, revoca la familia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      const second = await service.rotate(first.refreshToken, {
        userAgent: UA,
      });
      await service.rotate(second.refreshToken, { userAgent: UA });
      await rejects(service.rotate(first.refreshToken, { userAgent: UA }));
      expect(live()).toHaveLength(0);
    });

    it('justo en el límite de la gracia aún vale', async () => {
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += REFRESH_GRACE_MS;
      await expect(
        service.rotate(first.refreshToken, { userAgent: UA }),
      ).resolves.toBeDefined();
    });
  });

  describe('T-0075: sin «Recordarme», 7 d con cookie persistente (D-427)', () => {
    it('la renovación desliza los 7 d y siempre manda Max-Age', async () => {
      const first = await service.issue(user, { userAgent: UA });
      clock += 6 * DAY;
      const second = await service.rotate(first.refreshToken, {
        userAgent: UA,
      });
      expect(second.expiresAt.getTime()).toBe(clock + 7 * DAY);
      expect(second.maxAgeSeconds).toBe(7 * 86400);
    });

    it('una sesión abierta con el plazo viejo de 12 h toma los 7 d y la cookie persistente al renovar', async () => {
      const legacy = new AuthSessionsService(fake.prisma as never, {
        ...config,
        idleTtlMs: 12 * HOUR,
      });
      legacy.now = service.now;
      const first = await legacy.issue(user, { userAgent: UA });
      expect(first.expiresAt.getTime()).toBe(clock + 12 * HOUR);
      clock += 11 * HOUR;
      const out = await service.rotate(first.refreshToken, { userAgent: UA });
      expect(out.expiresAt.getTime()).toBe(clock + 7 * DAY);
      expect(out.maxAgeSeconds).toBe(7 * 86400);
      expect(live()[0]).toMatchObject({ rememberMe: false, isApp: false });
    });

    it('Max-Age con lo que quede hasta el tope absoluto', async () => {
      const short = new AuthSessionsService(fake.prisma as never, {
        ...config,
        absoluteTtlMs: 10 * DAY,
      });
      short.now = service.now;
      const first = await short.issue(user);
      clock += 5 * DAY;
      const out = await short.rotate(first.refreshToken, {});
      expect(out.maxAgeSeconds).toBe(5 * 86400);
    });
  });

  describe('T-0075 H1: subir la familia a app en el refresh (D-436)', () => {
    it('isApp en el refresh sube a 90 d y el sucesor queda como app', async () => {
      const first = await service.issue(user, { userAgent: UA });
      const out = await service.rotate(first.refreshToken, {
        userAgent: UA,
        isApp: true,
      });
      expect(out.expiresAt.getTime()).toBe(clock + 90 * DAY);
      expect(out.maxAgeSeconds).toBe(90 * 86400);
      expect(live()[0]).toMatchObject({ isApp: true, rememberMe: false });
      // y lo mantiene aunque el siguiente refresh no lo declare
      const next = await service.rotate(out.refreshToken, { userAgent: UA });
      expect(next.expiresAt.getTime()).toBe(clock + 90 * DAY);
      expect(live()[0].isApp).toBe(true);
    });

    it('nunca baja una familia de app', async () => {
      const first = await service.issue(user, { isApp: true, userAgent: UA });
      const out = await service.rotate(first.refreshToken, {
        userAgent: UA,
        isApp: false,
      });
      expect(out.expiresAt.getTime()).toBe(clock + 90 * DAY);
      expect(live()[0].isApp).toBe(true);
    });

    it('no pasa del tope absoluto de la familia', async () => {
      const short = new AuthSessionsService(fake.prisma as never, {
        ...config,
        absoluteTtlMs: 20 * DAY,
      });
      short.now = service.now;
      const first = await short.issue(user);
      const out = await short.rotate(first.refreshToken, { isApp: true });
      expect(out.expiresAt.getTime()).toBe(clock + 20 * DAY);
    });

    it('también sube si entra por la gracia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += HOUR;
      const out = await service.rotate(first.refreshToken, {
        userAgent: UA,
        isApp: true,
      });
      expect(out.maxAgeSeconds).toBe(90 * 86400);
      expect(live()[0].isApp).toBe(true);
    });
  });

  describe('T-0075 H2: gracia de 24 h por respuesta perdida (D-435)', () => {
    it('la gracia es de 24 h', () => {
      expect(REFRESH_GRACE_MS).toBe(24 * HOUR);
    });

    it.each([
      ['2 h', 2 * HOUR],
      ['23 h 59 min', 24 * HOUR - 60_000],
    ])(
      'a las %s con el sucesor sin usar reemite el sucesor',
      async (_n, wait) => {
        const first = await service.issue(user, { userAgent: UA });
        const lost = await service.rotate(first.refreshToken, {
          userAgent: UA,
        });
        clock += wait;
        const out = await service.rotate(first.refreshToken, {
          userAgent: UA,
        });
        expect(out.refreshToken).not.toBe(lost.refreshToken);
        expect(live()).toHaveLength(1);
        // el sucesor perdido ya no vale y su uso revoca la familia
        await rejects(service.rotate(lost.refreshToken, { userAgent: UA }));
        expect(live()).toHaveLength(0);
      },
    );

    it('pasadas 24 h revoca la familia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += 24 * HOUR + 1000;
      await rejects(service.rotate(first.refreshToken, { userAgent: UA }));
      expect(live()).toHaveLength(0);
    });

    it('a las 2 h, con el sucesor ya usado, revoca la familia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      const second = await service.rotate(first.refreshToken, {
        userAgent: UA,
      });
      clock += HOUR;
      await service.rotate(second.refreshToken, { userAgent: UA });
      clock += HOUR;
      await rejects(service.rotate(first.refreshToken, { userAgent: UA }));
      expect(live()).toHaveLength(0);
    });

    it('a las 2 h, con otro user-agent, revoca la familia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += 2 * HOUR;
      await rejects(
        service.rotate(first.refreshToken, { userAgent: 'Otro/1.0' }),
      );
      expect(live()).toHaveLength(0);
    });

    it('a las 2 h, un segundo uso del mismo padre revoca la familia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += 2 * HOUR;
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += 60_000;
      await rejects(service.rotate(first.refreshToken, { userAgent: UA }));
      expect(live()).toHaveLength(0);
    });

    it('pasado el minuto deja un warn con los segundos desde la rotación, sin el token (SEC-56)', async () => {
      const warn = jest.spyOn(service['logger'], 'warn');
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += 2 * HOUR;
      await service.rotate(first.refreshToken, { userAgent: UA });
      const message = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(message).toContain('Refresh por gracia tras 7200 s');
      expect(message).not.toContain(first.refreshToken);
    });

    it('dentro del minuto (F5, dos pestañas) se queda en log', async () => {
      const warn = jest.spyOn(service['logger'], 'warn');
      const log = jest.spyOn(service['logger'], 'log');
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += 3000;
      await service.rotate(first.refreshToken, { userAgent: UA });
      expect(warn).not.toHaveBeenCalled();
      expect(log.mock.calls.map((c) => String(c[0])).join('\n')).toContain(
        'Refresh por gracia tras 3 s',
      );
    });
  });

  describe('concurrencia', () => {
    it('dos rotate a la vez: gana uno, el otro entra por la gracia y queda una sola sesión viva', async () => {
      const first = await service.issue(user, { userAgent: UA });
      const results = await Promise.allSettled([
        service.rotate(first.refreshToken, { userAgent: UA }),
        service.rotate(first.refreshToken, { userAgent: UA }),
      ]);
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
      const rows = [...fake.sessions.values()];
      // un solo padre rotado, con la gracia consumida por el perdedor
      expect(rows.filter((r) => r.rotatedAt)).toHaveLength(1);
      expect(rows[0].graceUsedAt).not.toBeNull();
      expect(live()).toHaveLength(1);
    });

    it('tres rotate a la vez: solo uno rota y otro usa la gracia; el tercero revoca la familia', async () => {
      const first = await service.issue(user, { userAgent: UA });
      const results = await Promise.allSettled(
        [1, 2, 3].map(() =>
          service.rotate(first.refreshToken, { userAgent: UA }),
        ),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(live()).toHaveLength(0);
    });
  });

  describe('aislamiento entre talleres', () => {
    it('la reutilización o el logout en el taller A no revocan sesiones del taller B', async () => {
      const b = await service.issue({
        id: 'u2',
        tenantId: 't2',
        tokenVersion: 0,
      });
      const first = await service.issue(user, { userAgent: UA });
      await service.rotate(first.refreshToken, { userAgent: UA });
      clock += REFRESH_GRACE_MS + 1;
      await rejects(service.rotate(first.refreshToken, { userAgent: UA }));
      await service.revokeFamily(first.refreshToken);
      const rowB = [...fake.sessions.values()].find(
        (s) => s.tenantId === 't2',
      )!;
      expect(rowB.revokedAt).toBeNull();
      await expect(service.rotate(b.refreshToken, {})).resolves.toMatchObject({
        user: { id: 'u2', tenantId: 't2' },
      });
    });

    it('revokeAllForUser con el userId de otro taller no revoca nada', async () => {
      await service.issue({ id: 'u2', tenantId: 't2', tokenVersion: 0 });
      expect(await service.revokeAllForUser('t1', 'u2')).toBe(0);
      expect(live()).toHaveLength(1);
    });
  });

  describe('datos del usuario en la rotación', () => {
    it('devuelve el rol actual de la BD aunque la sesión se abriera con otro', async () => {
      const first = await service.issue(user);
      fake.users.get('u1')!.role = 'MECHANIC';
      const out = await service.rotate(first.refreshToken, {});
      expect(out.user.role).toBe('MECHANIC');
    });
  });

  describe('revokeAllForUser y limpieza', () => {
    it('solo revoca las sesiones del usuario de ese taller', async () => {
      await service.issue(user);
      await service.issue(user);
      await service.issue({ id: 'u2', tenantId: 't2', tokenVersion: 0 });
      expect(await service.revokeAllForUser('t2', 'u1')).toBe(0); // taller equivocado
      expect(live()).toHaveLength(3);
      expect(await service.revokeAllForUser('t1', 'u1')).toBe(2);
      expect(live()).toHaveLength(1);
    });

    it('deleteStale borra por expiresAt o revokedAt antiguos, no por rotatedAt', async () => {
      const a = await service.issue(user); // caducará
      const b = await service.issue(user); // revocada
      const c = await service.issue(user); // rotada hace tiempo, pero viva
      const d = await service.issue(user); // viva
      await service.revokeFamily(b.refreshToken);
      clock += 15 * DAY;
      await service.rotate(c.refreshToken, {}).catch(() => undefined); // caducada por inactividad (7 d)
      const rows = [...fake.sessions.values()];
      rows.find(
        (r) => r.tokenHash === hashRefreshToken(d.refreshToken),
      )!.expiresAt = new Date(clock + DAY);
      rows.find(
        (r) => r.tokenHash === hashRefreshToken(c.refreshToken),
      )!.rotatedAt = new Date(clock - 8 * DAY);
      rows.find(
        (r) => r.tokenHash === hashRefreshToken(c.refreshToken),
      )!.expiresAt = new Date(clock + DAY);
      void a;
      expect(await service.deleteStale()).toBe(2); // a (expiresAt) y b (revokedAt)
      expect(fake.sessions.size).toBe(2);
    });
  });
});
