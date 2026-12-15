import {
  fetchTextWithTimeout,
  fetchWithTimeout,
  OutboundBodyTooLargeError,
  OutboundHttpError,
} from './fetch-with-timeout';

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

describe('fetchTextWithTimeout (T-0074)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const stream = (chunks: string[], hang = false) => {
    const enc = new TextEncoder();
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = chunks.shift();
        if (next !== undefined) controller.enqueue(enc.encode(next));
        else if (!hang) controller.close();
        else return new Promise<void>(() => undefined);
      },
      cancel() {
        cancelled = true;
      },
    });
    return { body, wasCancelled: () => cancelled };
  };

  it('lee el cuerpo entero si cabe', async () => {
    const { body } = stream(['hola ', 'mundo']);
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(body));
    await expect(
      fetchTextWithTimeout('https://x.test', {}, 100, 100),
    ).resolves.toEqual({ status: 200, ok: true, body: 'hola mundo' });
  });

  it('un cuerpo a goteo que no termina da TIMEOUT dentro del plazo', async () => {
    jest.useFakeTimers();
    const { body } = stream(['a'], true);
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(body));
    const result = fetchTextWithTimeout('https://x.test', {}, 8000, 100).catch(
      (e: unknown) => e,
    );
    await jest.advanceTimersByTimeAsync(7999);
    let settled = false;
    void result.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await jest.advanceTimersByTimeAsync(2);
    expect(((await result) as OutboundHttpError).kind).toBe('TIMEOUT');
  });

  it('corta al pasar el tope sin leer el resto y cancela el stream', async () => {
    const chunks = ['aaaa', 'bbbb', 'cccc', 'dddd'];
    const { body, wasCancelled } = stream(chunks);
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(body));
    await expect(
      fetchTextWithTimeout('https://x.test', {}, 1000, 6),
    ).rejects.toBeInstanceOf(OutboundBodyTooLargeError);
    expect(wasCancelled()).toBe(true);
    expect(chunks.length).toBeGreaterThan(0);
  });

  it('Content-Length por encima del tope se rechaza sin leer', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response('x', { headers: { 'content-length': '999' } }),
      );
    await expect(
      fetchTextWithTimeout('https://x.test', {}, 1000, 10),
    ).rejects.toBeInstanceOf(OutboundBodyTooLargeError);
  });

  it('un estado no 2xx no lee el cuerpo', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('error', { status: 503 }));
    await expect(
      fetchTextWithTimeout('https://x.test', {}, 1000, 10),
    ).resolves.toEqual({ status: 503, ok: false, body: '' });
  });

  it('un fallo de red es NETWORK y fuerza redirect:error', async () => {
    const spy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new TypeError('x'));
    const error = await fetchTextWithTimeout(
      'https://x.test',
      {},
      100,
      10,
    ).catch((e: unknown) => e);
    expect((error as OutboundHttpError).kind).toBe('NETWORK');
    expect(spy.mock.calls[0][1]?.redirect).toBe('error');
  });
});
