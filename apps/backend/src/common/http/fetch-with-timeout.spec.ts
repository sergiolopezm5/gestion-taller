import { fetchWithTimeout, OutboundHttpError } from './fetch-with-timeout';

describe('fetchWithTimeout (común)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('no sigue redirecciones: fuerza redirect:error', async () => {
    const spy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('ok'));
    await fetchWithTimeout('https://x.test', { redirect: 'follow' }, 100);
    expect(spy.mock.calls[0][1]?.redirect).toBe('error');
  });

  it('un fallo de red lanza OutboundHttpError NETWORK sin texto de dominio', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('redirect'));
    const error = await fetchWithTimeout('https://x.test', {}, 100).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(OutboundHttpError);
    expect((error as OutboundHttpError).kind).toBe('NETWORK');
  });

  it('el timeout aborta y lanza OutboundHttpError TIMEOUT', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abort = new Error('aborted');
            abort.name = 'AbortError';
            reject(abort);
          });
        }),
    );
    const error = await fetchWithTimeout('https://x.test', {}, 10).catch(
      (e: unknown) => e,
    );
    expect((error as OutboundHttpError).kind).toBe('TIMEOUT');
  });
});
