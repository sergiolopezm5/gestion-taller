import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { validKeys } from '../testing/fake-push-prisma';
import { SubscribePushDto } from './subscribe-push.dto';
import { UpdatePushPreferencesDto } from './update-push-preferences.dto';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';

async function errors(body: unknown, cls: any = SubscribePushDto) {
  return validate(plainToInstance(cls, body) as object, {
    whitelist: true,
  });
}

describe('SubscribePushDto (D-258)', () => {
  it('admite un cuerpo correcto', async () => {
    expect(await errors({ endpoint: ENDPOINT, keys: validKeys() })).toEqual([]);
  });

  it('sin keys → error', async () => {
    expect((await errors({ endpoint: ENDPOINT })).length).toBeGreaterThan(0);
  });

  it('keys como string o array → error', async () => {
    expect(
      (await errors({ endpoint: ENDPOINT, keys: 'abc' })).length,
    ).toBeGreaterThan(0);
    expect(
      (await errors({ endpoint: ENDPOINT, keys: [] })).length,
    ).toBeGreaterThan(0);
  });

  it('p256dh de otro tamaño, sin 0x04 o no base64url → error', async () => {
    const k = validKeys();
    const short = Buffer.alloc(64, 4).toString('base64url');
    const noPrefix = Buffer.alloc(65, 7).toString('base64url');
    for (const p256dh of [short, noPrefix, 'a+b/c=', '', 'x'.repeat(200)])
      expect(
        (await errors({ endpoint: ENDPOINT, keys: { ...k, p256dh } })).length,
      ).toBeGreaterThan(0);
  });

  it('auth que no decodifica a 16 bytes → error', async () => {
    const k = validKeys();
    for (const auth of [
      Buffer.alloc(15).toString('base64url'),
      Buffer.alloc(17).toString('base64url'),
      '%%%',
    ])
      expect(
        (await errors({ endpoint: ENDPOINT, keys: { ...k, auth } })).length,
      ).toBeGreaterThan(0);
  });

  it('endpoint http, no URL o de más de 1024 → error', async () => {
    const keys = validKeys();
    for (const endpoint of [
      'http://fcm.googleapis.com/x',
      'no-url',
      `https://fcm.googleapis.com/${'a'.repeat(1100)}`,
      undefined,
    ])
      expect((await errors({ endpoint, keys })).length).toBeGreaterThan(0);
  });
});

describe('UpdatePushPreferencesDto', () => {
  it('admite hasta 4 elementos válidos', async () => {
    expect(
      await errors(
        { items: [{ kind: 'ASSISTANT_RESULT', enabled: false }] },
        UpdatePushPreferencesDto,
      ),
    ).toEqual([]);
  });

  it('rechaza más de 4, kind desconocido y enabled no booleano', async () => {
    const item = { kind: 'ASSISTANT_RESULT', enabled: true };
    for (const body of [
      { items: Array(5).fill(item) },
      { items: [{ kind: 'TEST', enabled: true }] },
      { items: [{ kind: 'ASSISTANT_RESULT', enabled: 'yes' }] },
      { items: [] },
      {},
    ])
      expect(
        (await errors(body, UpdatePushPreferencesDto)).length,
      ).toBeGreaterThan(0);
  });
});
