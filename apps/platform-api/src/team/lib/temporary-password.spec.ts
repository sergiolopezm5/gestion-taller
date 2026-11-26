import {
  TEMPORARY_PASSWORD_TTL_MS,
  temporaryPasswordExpiry,
} from './temporary-password';

describe('temporaryPasswordExpiry', () => {
  it('caduca a las 72 horas', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    expect(TEMPORARY_PASSWORD_TTL_MS).toBe(72 * 3600 * 1000);
    expect(temporaryPasswordExpiry(now).toISOString()).toBe(
      '2026-01-04T00:00:00.000Z',
    );
  });
});
