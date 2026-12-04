import { ForbiddenException } from '@nestjs/common';
import { REAUTH_WINDOW_MS } from './auth-context';
import { assertFreshReauth } from './reauth';

const actor = (reauthAt: Date | null) => ({
  session: { id: 's', stage: 'FULL' as const, expiresAt: new Date(), reauthAt },
});

describe('assertFreshReauth', () => {
  const now = Date.now();

  it('pasa con una reautenticación reciente', () => {
    expect(() =>
      assertFreshReauth(actor(new Date(now - 1000)), now),
    ).not.toThrow();
    expect(() =>
      assertFreshReauth(actor(new Date(now - REAUTH_WINDOW_MS)), now),
    ).not.toThrow();
  });

  it.each([
    ['sin reauth', actor(null)],
    ['caducada', actor(new Date(Date.now() - REAUTH_WINDOW_MS - 1000))],
    ['sin sesión', undefined],
  ])('403 REAUTH_REQUIRED: %s', (_name, who) => {
    try {
      assertFreshReauth(who);
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        statusCode: 403,
        code: 'REAUTH_REQUIRED',
      });
    }
  });
});
