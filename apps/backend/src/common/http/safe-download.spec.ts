import { EventEmitter } from 'node:events';
import { DownloadError, downloadLimited } from './safe-download';

const OPTIONS = {
  allowedHosts: ['img.example.com'],
  maxBytes: 100,
  timeoutMs: 50,
  userAgent: 'Test/1.0',
  accept: 'image/*',
};
const URL_OK = 'https://img.example.com/a.png';

interface FakeResponse {
  status?: number;
  headers?: Record<string, string>;
  chunks?: Buffer[];
  /** No termina nunca (para el tiempo de espera). */
  hang?: boolean;
  netError?: boolean;
  errorCode?: string;
}

/** Transporte falso: no abre sockets. Guarda las opciones con las que se le llamó. */
function fakeTransport(response: FakeResponse) {
  const calls: any[] = [];
  const destroyed = { req: false, res: false };
  const request = (options: any, cb: (res: any) => void) => {
    calls.push(options);
    const req: any = new EventEmitter();
    req.end = () => {
      if (response.netError) {
        setImmediate(() =>
          req.emit(
            'error',
            Object.assign(new Error('ECONNRESET'), {
              code: response.errorCode,
            }),
          ),
        );
        return;
      }
      if (response.hang) return;
      const res: any = new EventEmitter();
      res.statusCode = response.status ?? 200;
      res.headers = response.headers ?? { 'content-type': 'image/png' };
      res.destroy = () => {
        destroyed.res = true;
      };
      cb(res);
      setImmediate(() => {
        for (const chunk of response.chunks ?? []) res.emit('data', chunk);
        res.emit('end');
      });
    };
    req.destroy = () => {
      destroyed.req = true;
    };
    return req;
  };
  return { request: request as never, calls, destroyed };
}

const failure = async (url: string, response: FakeResponse) => {
  const t = fakeTransport(response);
  const error = await downloadLimited(url, OPTIONS, {
    request: t.request,
  }).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(DownloadError);
  return { error: error as DownloadError, t };
};

describe('downloadLimited', () => {
  it('descarga y envía solo User-Agent y Accept, sin compresión y con nuestro lookup', async () => {
    const t = fakeTransport({ chunks: [Buffer.from('ab'), Buffer.from('cd')] });
    const lookup = jest.fn();
    const result = await downloadLimited(URL_OK, OPTIONS, {
      request: t.request,
      lookup: lookup as never,
    });
    expect(result.body.toString()).toBe('abcd');
    expect(result.contentType).toBe('image/png');
    const sent = t.calls[0];
    expect(sent.headers).toEqual({
      'User-Agent': 'Test/1.0',
      Accept: 'image/*',
      'Accept-Encoding': 'identity',
    });
    expect(sent).toMatchObject({
      protocol: 'https:',
      hostname: 'img.example.com',
      path: '/a.png',
      method: 'GET',
      agent: false,
    });
    expect(sent.lookup).toBe(lookup);
  });

  it.each([
    ['host fuera de la lista', 'https://evil.example.com/a.png'],
    ['http', 'http://img.example.com/a.png'],
    ['puerto no estándar', 'https://img.example.com:8443/a.png'],
    ['credenciales', 'https://u:p@img.example.com/a.png'],
    ['IP literal', 'https://8.8.8.8/a.png'],
    ['URL inválida', 'no-es-url'],
  ])('rechaza sin red: %s', (_name, url) => {
    const t = fakeTransport({});
    return expect(downloadLimited(url, OPTIONS, { request: t.request }))
      .rejects.toMatchObject({ kind: 'definitive', reason: expect.any(String) })
      .then(() => expect(t.calls).toHaveLength(0));
  });

  it('el host se compara sin distinguir mayúsculas', async () => {
    const t = fakeTransport({ chunks: [Buffer.from('x')] });
    await downloadLimited('https://IMG.Example.com/a.png', OPTIONS, {
      request: t.request,
    });
    expect(t.calls).toHaveLength(1);
  });

  it('una redirección es fallo definitivo y no se sigue', async () => {
    const { error, t } = await failure(URL_OK, {
      status: 302,
      headers: { location: 'https://127.0.0.1/' },
    });
    expect(error).toMatchObject({ kind: 'definitive', reason: 'redirect' });
    expect(t.calls).toHaveLength(1);
  });

  it.each([
    [404, 'definitive'],
    [410, 'definitive'],
    [403, 'transient'],
    [429, 'transient'],
    [503, 'transient'],
  ])('estado %i es %s', async (status, kind) => {
    const { error } = await failure(URL_OK, { status });
    expect(error).toMatchObject({ kind, status });
  });

  it('Content-Length por encima del tope: rechazo sin leer', async () => {
    const { error, t } = await failure(URL_OK, {
      headers: { 'content-length': '101', 'content-type': 'image/png' },
      chunks: [Buffer.alloc(101)],
    });
    expect(error).toMatchObject({ kind: 'definitive', reason: 'too-large' });
    expect(t.destroyed.res).toBe(true);
  });

  it('cuerpo por encima del tope sin Content-Length: se aborta al pasarlo', async () => {
    const { error, t } = await failure(URL_OK, {
      chunks: [Buffer.alloc(60), Buffer.alloc(60), Buffer.alloc(60)],
    });
    expect(error).toMatchObject({ kind: 'definitive', reason: 'too-large' });
    expect(t.destroyed.res).toBe(true);
  });

  it('Content-Encoding distinto de identity es definitivo', async () => {
    const { error } = await failure(URL_OK, {
      headers: { 'content-encoding': 'gzip' },
    });
    expect(error).toMatchObject({ kind: 'definitive', reason: 'encoding' });
  });

  it('un destino no público (ENOTPUBLIC del lookup) es transitorio con motivo propio', async () => {
    const { error } = await failure(URL_OK, {
      netError: true,
      errorCode: 'ENOTPUBLIC',
    });
    expect(error).toMatchObject({ kind: 'transient', reason: 'not-public' });
    expect(error.message).not.toContain('example.com');
  });

  it('error de red y tiempo agotado son transitorios', async () => {
    const net = await failure(URL_OK, { netError: true });
    expect(net.error).toMatchObject({ kind: 'transient', reason: 'network' });
    const slow = await failure(URL_OK, { hang: true });
    expect(slow.error).toMatchObject({ kind: 'transient', reason: 'timeout' });
    expect(slow.t.destroyed.req).toBe(true);
  });

  it.each([301, 302, 303, 307, 308])(
    'redirección %i: definitiva, sin segunda petición',
    async (status) => {
      const { error, t } = await failure(URL_OK, {
        status,
        headers: { location: 'https://img.example.com/b.png' },
      });
      expect(error).toMatchObject({ kind: 'definitive', reason: 'redirect' });
      expect(t.calls).toHaveLength(1);
    },
  );

  it('Content-Encoding gzip y br se rechazan; identity se acepta', async () => {
    for (const encoding of ['gzip', 'br', 'GZIP']) {
      const { error } = await failure(URL_OK, {
        headers: { 'content-encoding': encoding },
      });
      expect(error).toMatchObject({ reason: 'encoding' });
    }
    const t = fakeTransport({
      headers: { 'content-encoding': 'identity' },
      chunks: [Buffer.from('ok')],
    });
    const ok = await downloadLimited(URL_OK, OPTIONS, { request: t.request });
    expect(ok.body.toString()).toBe('ok');
  });

  it('en streaming: tras pasar el tope se destruye y no se acumulan los chunks siguientes', async () => {
    const res: any = new EventEmitter();
    res.statusCode = 200;
    res.headers = { 'content-type': 'image/png' };
    let destroyed = 0;
    res.destroy = () => {
      destroyed += 1;
    };
    const request = ((_o: unknown, cb: (r: any) => void) => {
      const req: any = new EventEmitter();
      req.end = () => {
        cb(res);
        setImmediate(() => {
          // Un cuerpo de 10 MB en chunks de 50 B: el 3.º ya pasa del tope de 100 B.
          for (let i = 0; i < 200_000 && destroyed === 0; i++)
            res.emit('data', Buffer.alloc(50));
          // Si el consumidor siguiera acumulando, esto llegaría a resolver con datos.
          res.emit('data', Buffer.alloc(50));
          res.emit('end');
        });
      };
      req.destroy = jest.fn();
      return req;
    }) as never;
    await expect(
      downloadLimited(URL_OK, OPTIONS, { request }),
    ).rejects.toMatchObject({ kind: 'definitive', reason: 'too-large' });
    expect(destroyed).toBe(1);
  });

  it('cabecera de red rota a mitad de cuerpo (aborted) es transitoria', async () => {
    const res: any = new EventEmitter();
    res.statusCode = 200;
    res.headers = {};
    res.destroy = jest.fn();
    const request = ((_o: unknown, cb: (r: any) => void) => {
      const req: any = new EventEmitter();
      req.end = () => {
        cb(res);
        setImmediate(() => res.emit('aborted'));
      };
      req.destroy = jest.fn();
      return req;
    }) as never;
    await expect(
      downloadLimited(URL_OK, OPTIONS, { request }),
    ).rejects.toMatchObject({ kind: 'transient', reason: 'network' });
  });

  it('con el lookup real, un host que resuelve a loopback no conecta (sin salir a Internet)', async () => {
    // Sin transporte falso: https.request real con publicOnlyLookup; localhost → 127.0.0.1/::1.
    await expect(
      downloadLimited(
        'https://localhost/a.png',
        { ...OPTIONS, allowedHosts: ['localhost'], timeoutMs: 3000 },
        {},
      ),
    ).rejects.toMatchObject({ kind: 'transient', reason: 'not-public' });
  });
});
