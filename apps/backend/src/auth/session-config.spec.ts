import {
  loadSessionConfig,
  parseCookiePath,
  parseCookieSecure,
  parseDuration,
} from './session-config';
import {
  buildClearCookie,
  buildRefreshCookie,
  parseCookies,
} from './session-cookie';

describe('session-config', () => {
  it('trae los valores por defecto', () => {
    expect(loadSessionConfig(() => undefined)).toEqual({
      idleTtlMs: 7 * 86_400_000,
      rememberTtlMs: 30 * 86_400_000,
      appTtlMs: 90 * 86_400_000,
      absoluteTtlMs: 365 * 86_400_000,
      cookieSecure: 'auto',
      cookiePath: '/auth',
    });
  });

  it('lee las variables de entorno', () => {
    const env: Record<string, string> = {
      SESSION_IDLE_TTL: '30m',
      SESSION_REMEMBER_TTL: '7d',
      SESSION_APP_TTL: '45s',
      SESSION_ABSOLUTE_TTL: '2d',
      SESSION_COOKIE_SECURE: 'TRUE',
      SESSION_COOKIE_PATH: '/api/auth',
    };
    expect(loadSessionConfig((k) => env[k])).toEqual({
      idleTtlMs: 30 * 60_000,
      rememberTtlMs: 7 * 86_400_000,
      appTtlMs: 45_000,
      absoluteTtlMs: 2 * 86_400_000,
      cookieSecure: true,
      cookiePath: '/api/auth',
    });
  });

  it.each(['', '12', 'h', '0h', '1.5h', '-1h', '12 semanas', '1w'])(
    'rechaza la duración %p',
    (raw) => {
      expect(() => parseDuration(raw, 'X')).toThrow(/X no válido/);
    },
  );

  it('loadSessionConfig lanza si una duración o el flag no valen', () => {
    expect(() =>
      loadSessionConfig((k) =>
        k === 'SESSION_IDLE_TTL' ? 'mucho' : undefined,
      ),
    ).toThrow(/SESSION_IDLE_TTL/);
    expect(() => parseCookieSecure('quizá')).toThrow(/SESSION_COOKIE_SECURE/);
  });

  it.each(['auth', '/a;b', '/a b', '/a\nb'])('rechaza el Path %p', (raw) => {
    expect(() => parseCookiePath(raw)).toThrow(/SESSION_COOKIE_PATH/);
  });
});

describe('session-cookie', () => {
  it('parsea la cabecera y se queda con la primera cookie repetida', () => {
    const cookies = parseCookies(
      'a=1; gt_refresh=uno; b="dos"; gt_refresh=otro',
    );
    expect(cookies.get('gt_refresh')).toBe('uno');
    expect(cookies.get('b')).toBe('dos');
    expect(parseCookies(undefined).size).toBe(0);
  });

  it('la cookie siempre es persistente, con Max-Age (D-427)', () => {
    expect(
      buildRefreshCookie('v', {
        secure: false,
        path: '/auth',
        maxAgeSeconds: 7 * 86400,
      }),
    ).toBe(
      'gt_refresh=v; HttpOnly; SameSite=Strict; Path=/auth; Max-Age=604800',
    );
    expect(
      buildRefreshCookie('v', {
        secure: true,
        path: '/api/auth',
        maxAgeSeconds: 60,
      }),
    ).toBe(
      'gt_refresh=v; HttpOnly; SameSite=Strict; Path=/api/auth; Secure; Max-Age=60',
    );
  });

  it('al borrar usa el mismo nombre y Path con Max-Age=0', () => {
    expect(buildClearCookie({ secure: true, path: '/auth' })).toBe(
      'gt_refresh=; HttpOnly; SameSite=Strict; Path=/auth; Secure; Max-Age=0',
    );
  });
});
