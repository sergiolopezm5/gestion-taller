import { errorForStatus, fetchWithTimeout } from './http';

describe('errorForStatus', () => {
  const cases: Array<[number, string]> = [
    [401, 'AUTH'],
    [403, 'AUTH'],
    [429, 'QUOTA'],
    [404, 'CONFIG'],
    [413, 'TOO_LARGE'],
    [415, 'UNSUPPORTED_AUDIO'],
    [500, 'BAD_RESPONSE'],
  ];
  it.each(cases)('estado %i -> %s', (status, kind) => {
    expect(errorForStatus(status).kind).toBe(kind);
  });

  it('400 con audio -> UNSUPPORTED_AUDIO; clave inválida -> AUTH', () => {
    expect(errorForStatus(400, '', { badRequestIsAudio: true }).kind).toBe(
      'UNSUPPORTED_AUDIO',
    );
    expect(errorForStatus(400, 'API_KEY_INVALID').kind).toBe('AUTH');
  });

  it('el mensaje nunca contiene el cuerpo', () => {
    for (const status of [400, 401, 429, 500, 502]) {
      expect(
        errorForStatus(status, 'SECRETO-del-cuerpo matrícula 1234 BCD').message,
      ).not.toMatch(/SECRETO|1234/);
    }
  });
});

describe('fetchWithTimeout', () => {
  afterEach(() => jest.restoreAllMocks());

  it('no sigue redirecciones (redirect: error) aunque el llamante pida otra cosa (SEC-34)', async () => {
    const spy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{}'));
    await fetchWithTimeout('https://x.test', { redirect: 'follow' }, 100);
    expect(spy.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
  });

  it('una redirección rechazada por fetch -> NETWORK', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('redirect'));
    await expect(
      fetchWithTimeout('https://x.test', {}, 100),
    ).rejects.toMatchObject({ kind: 'NETWORK' });
  });

  it('red -> NETWORK', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('boom'));
    await expect(
      fetchWithTimeout('https://x.test', {}, 100),
    ).rejects.toMatchObject({ kind: 'NETWORK' });
  });

  it('aborto -> TIMEOUT', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockImplementation(
        (_url, init) =>
          new Promise((_res, rej) =>
            (init as RequestInit).signal?.addEventListener('abort', () =>
              rej(Object.assign(new Error('a'), { name: 'AbortError' })),
            ),
          ),
      );
    await expect(
      fetchWithTimeout('https://x.test', {}, 5),
    ).rejects.toMatchObject({ kind: 'TIMEOUT' });
  });
});
