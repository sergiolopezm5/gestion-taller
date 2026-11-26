import {
  ACTIVATION_CODE_TTL_MS,
  hashActivationCode,
  hashRegistrationToken,
  isExpired,
  issueActivationCode,
  issueRegistrationToken,
  normalizeActivationCode,
  REGISTRATION_TOKEN_TTL_MS,
  sha256Hex,
} from './secrets';

describe('secrets', () => {
  const now = new Date('2026-01-01T00:00:00Z');

  it('token de registro: 256 bits en base64url, hash sha256 y 72 h', () => {
    const t = issueRegistrationToken(now);
    expect(t.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(t.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(t.hash).toBe(sha256Hex(t.secret));
    expect(t.hash).toBe(hashRegistrationToken(t.secret));
    expect(t.secret).not.toContain(t.hash);
    expect(t.expiresAt.getTime() - now.getTime()).toBe(
      REGISTRATION_TOKEN_TTL_MS,
    );
    expect(REGISTRATION_TOKEN_TTL_MS).toBe(72 * 3600_000);
  });

  it('código de activación: 24 caracteres Crockford en grupos de 4 y 7 días', () => {
    const c = issueActivationCode(now);
    expect(c.secret).toMatch(
      /^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/,
    );
    expect(c.hash).toBe(hashActivationCode(c.secret));
    expect(c.expiresAt.getTime() - now.getTime()).toBe(ACTIVATION_CODE_TTL_MS);
    expect(ACTIVATION_CODE_TTL_MS).toBe(7 * 24 * 3600_000);
  });

  it('los secretos no se repiten', () => {
    const tokens = new Set(
      Array.from({ length: 200 }, () => issueRegistrationToken().secret),
    );
    const codes = new Set(
      Array.from({ length: 200 }, () => issueActivationCode().secret),
    );
    expect(tokens.size).toBe(200);
    expect(codes.size).toBe(200);
  });

  it('el código se normaliza antes del hash', () => {
    const c = issueActivationCode();
    const typed = ` ${c.secret.toLowerCase().replace(/-/g, ' ')} `;
    expect(hashActivationCode(typed)).toBe(c.hash);
    expect(normalizeActivationCode('o1il-0')).toBe('01110');
  });

  it('isExpired', () => {
    expect(isExpired(new Date(now.getTime() + 1), now)).toBe(false);
    expect(isExpired(now, now)).toBe(true);
    expect(isExpired(null, now)).toBe(true);
  });
});
