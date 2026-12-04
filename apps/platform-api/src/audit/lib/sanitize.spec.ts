import { sanitizeForAudit } from './sanitize';

describe('sanitizeForAudit', () => {
  it('filtra secretos a cualquier profundidad', () => {
    const out = sanitizeForAudit({
      email: 'a@b.c',
      passwordHash: 'x',
      password: 'y',
      totpSecretEnc: 'z',
      recoveryCodes: ['a'],
      nested: {
        sessionToken: 't',
        apiKey: 'k',
        ok: 1,
        list: [{ secret: 's', n: 2 }],
      },
    });
    expect(out).toEqual({
      email: 'a@b.c',
      passwordHash: '[FILTRADO]',
      password: '[FILTRADO]',
      totpSecretEnc: '[FILTRADO]',
      recoveryCodes: '[FILTRADO]',
      nested: {
        sessionToken: '[FILTRADO]',
        apiKey: '[FILTRADO]',
        ok: 1,
        list: [{ secret: '[FILTRADO]', n: 2 }],
      },
    });
  });

  it('deja pasar booleanos de estado pero filtra los secretos con nombre parecido', () => {
    expect(
      sanitizeForAudit({
        totpEnabled: false,
        mustChangePassword: true,
        totpSecretEnc: 'x',
        totpPendingSecretEnc: 'y',
        recoveryCodeHashes: ['h'],
      }),
    ).toEqual({
      totpEnabled: false,
      mustChangePassword: true,
      totpSecretEnc: '[FILTRADO]',
      totpPendingSecretEnc: '[FILTRADO]',
      recoveryCodeHashes: '[FILTRADO]',
    });
  });

  it('serializa fechas, descarta undefined y recorta textos largos', () => {
    const out = sanitizeForAudit({
      at: new Date('2026-01-01T00:00:00Z'),
      gone: undefined,
      long: 'x'.repeat(600),
    }) as Record<string, string>;
    expect(out.at).toBe('2026-01-01T00:00:00.000Z');
    expect('gone' in out).toBe(false);
    expect(out.long.length).toBe(501);
  });
});
