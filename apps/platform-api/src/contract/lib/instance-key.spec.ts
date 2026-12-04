import { sha256Hex } from '../../lifecycle/secrets';
import {
  generateInstanceKey,
  hashPresentedKey,
  matchKey,
  PREVIOUS_KEY_TTL_MS,
} from './instance-key';

describe('clave de instancia', () => {
  const now = new Date('2026-11-26T12:00:00Z');
  const current = generateInstanceKey();
  const previous = generateInstanceKey();
  const holder = (previousExpiresAt: Date | null) => ({
    keyHash: current.hash,
    previousKeyHash: previous.hash,
    previousKeyExpiresAt: previousExpiresAt,
  });

  it('genera 256 bits en base64url y su SHA-256', () => {
    expect(current.key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(current.hash).toBe(sha256Hex(current.key));
  });

  it('acepta la actual y la anterior mientras no caduque', () => {
    const alive = holder(new Date(now.getTime() + PREVIOUS_KEY_TTL_MS));
    expect(matchKey(alive, hashPresentedKey(current.key), now)).toBe('current');
    expect(matchKey(alive, hashPresentedKey(previous.key), now)).toBe(
      'previous',
    );
  });

  it('rechaza la anterior caducada, una errónea, sin forma o sin instancia', () => {
    const dead = holder(new Date(now.getTime() - 1));
    expect(matchKey(dead, hashPresentedKey(previous.key), now)).toBeNull();
    expect(
      matchKey(dead, hashPresentedKey(generateInstanceKey().key), now),
    ).toBeNull();
    expect(matchKey(dead, hashPresentedKey('corta'), now)).toBeNull();
    expect(matchKey(dead, hashPresentedKey(undefined), now)).toBeNull();
    expect(matchKey(null, hashPresentedKey(current.key), now)).toBeNull();
  });

  it('una instancia sin clave nunca coincide', () => {
    const none = {
      keyHash: null,
      previousKeyHash: null,
      previousKeyExpiresAt: null,
    };
    expect(matchKey(none, hashPresentedKey(current.key), now)).toBeNull();
    expect(matchKey(none, null, now)).toBeNull();
  });
});
