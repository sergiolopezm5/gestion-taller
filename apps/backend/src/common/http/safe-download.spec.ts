import { EventEmitter } from 'node:events';
import { parseAllowedTargets } from './allowed-targets';
import { DownloadError, downloadLimited, MAX_REDIRECTS } from './safe-download';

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

/** Como `fakeTransport`, pero con una respuesta distinta por petición (para las redirecciones). */
function sequenceTransport(responses: FakeResponse[]) {
  const calls: any[] = [];
  const destroyed = { req: false, res: false };
  let index = 0;
  const request = (options: any, cb: (res: any) => void) => {
    calls.push(options);
    const response = responses[Math.min(index++, responses.length - 1)];
    const single = fakeTransport(response);
    const req = (single.request as any)(options, cb);
    const destroy = req.destroy;
    req.destroy = () => {
      destroyed.req = true;
      destroy();
    };
    return req;
  };
  return { request: request as never, calls, destroyed };
}

/** Respuestas que llegan tras `delay` ms (con temporizadores falsos), una por petición. */
function delayedSequence(
  steps: Array<{ delay: number; response: FakeResponse }>,
) {
  const calls: any[] = [];
  let index = 0;
  const request = (options: any, cb: (res: any) => void) => {
    calls.push(options);
    const step = steps[Math.min(index++, steps.length - 1)];
    const req: any = new EventEmitter();
    req.destroy = () => undefined;
    req.end = () => {
      setTimeout(() => {
        const res: any = new EventEmitter();
        res.statusCode = step.response.status ?? 200;
        res.headers = step.response.headers ?? {};
        res.destroy = () => undefined;
        cb(res);
        setTimeout(() => {
          for (const chunk of step.response.chunks ?? [])
            res.emit('data', chunk);
          res.emit('end');
        }, 0);
      }, step.delay);
    };
    return req;
  };
  return { request: request as never, calls };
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

  it('una redirección a una IP literal es fallo definitivo y no se sigue', async () => {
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

  describe('redirecciones (T-0085: castrol.com → www.castrol.com, IADA → /en/)', () => {
    const HOSTS = {
      ...OPTIONS,
      allowedHosts: ['castrol.com', 'www.castrol.com'],
    };
    const redirect = (status: number, location?: string): FakeResponse => ({
      status,
      headers: location ? { location } : {},
    });
    const image: FakeResponse = {
      status: 200,
      headers: { 'content-type': 'image/jpeg' },
      chunks: [Buffer.from('img')],
    };
    const run = (
      responses: FakeResponse[],
      url = 'https://castrol.com/a.jpg?v=1',
    ) => {
      const t = sequenceTransport(responses);
      const result = downloadLimited(url, HOSTS, { request: t.request });
      return { t, result };
    };

    it.each([301, 302, 303, 307, 308])(
      '%i a un host permitido: se sigue con las mismas cabeceras y el mismo lookup',
      async (status) => {
        const lookup = jest.fn() as never;
        const t = sequenceTransport([
          redirect(status, 'https://www.castrol.com/a.jpg?v=1'),
          image,
        ]);
        const result = await downloadLimited(
          'https://castrol.com/a.jpg?v=1',
          HOSTS,
          {
            request: t.request,
            lookup,
          },
        );
        expect(result.body.toString()).toBe('img');
        expect(t.calls).toHaveLength(2);
        expect(t.calls[1]).toMatchObject({
          protocol: 'https:',
          hostname: 'www.castrol.com',
          path: '/a.jpg?v=1',
          lookup,
          headers: {
            'User-Agent': 'Test/1.0',
            Accept: 'image/*',
            'Accept-Encoding': 'identity',
          },
        });
      },
    );

    it('Location relativa: se resuelve contra la URL actual (IADA /product/x/ → /en/product/x/)', async () => {
      const { t, result } = run(
        [redirect(301, '/en/product/x/'), image],
        'https://www.castrol.com/product/x/',
      );
      await expect(result).resolves.toMatchObject({ status: 200 });
      expect(t.calls[1]).toMatchObject({
        hostname: 'www.castrol.com',
        path: '/en/product/x/',
      });
    });

    it.each([
      ['http', 'http://www.castrol.com/a.jpg'],
      ['IP literal', 'https://10.0.0.1/a.jpg'],
      ['IP en hexadecimal', 'https://0x7f000001/a.jpg'],
      ['IPv6 literal', 'https://[::1]/a.jpg'],
      ['puerto', 'https://www.castrol.com:8443/a.jpg'],
      ['credenciales', 'https://user:pw@www.castrol.com/a.jpg'],
      ['esquema raro', 'file:///etc/passwd'],
      ['javascript', 'javascript:alert(1)'],
      [
        'usuario que imita el host',
        'https://www.castrol.com@evil.example.com/',
      ],
    ])('a %s: definitiva, sin segunda petición', async (_label, location) => {
      const { t, result } = run([redirect(302, location), image]);
      await expect(result).rejects.toMatchObject({
        kind: 'definitive',
        reason: 'redirect',
        status: 302,
      });
      expect(t.calls).toHaveLength(1);
    });

    it.each([
      ['otro host', 'https://evil.example.com/a.jpg'],
      ['protocol-relative', '//evil.example.com/a'],
      ['barras invertidas', 'https:\\\\evil.example.com\\a'],
      ['punto final', 'https://www.castrol.com./a'],
      ['homógrafo IDN', 'https://www.саstrol.com/a'],
    ])(
      'a %s (https válido fuera de la lista): transitoria sin caché negativa, sin segunda petición',
      async (_label, location) => {
        const { t, result } = run([redirect(301, location), image]);
        await expect(result).rejects.toMatchObject({
          kind: 'transient',
          reason: 'redirect-host',
          status: 301,
        });
        expect(t.calls).toHaveLength(1);
      },
    );

    it('host en mayúsculas: se normaliza y se sigue', async () => {
      const { t, result } = run([
        redirect(301, 'HTTPS://WWW.CASTROL.COM/a.jpg'),
        image,
      ]);
      await expect(result).resolves.toMatchObject({ status: 200 });
      expect(t.calls[1]).toMatchObject({
        hostname: 'www.castrol.com',
        path: '/a.jpg',
      });
    });

    it('sin Location: definitiva', async () => {
      const { t, result } = run([redirect(301), image]);
      await expect(result).rejects.toMatchObject({
        kind: 'definitive',
        reason: 'redirect',
      });
      expect(t.calls).toHaveLength(1);
    });

    it(`sigue como mucho ${MAX_REDIRECTS} saltos`, async () => {
      const loop = redirect(301, 'https://www.castrol.com/a.jpg');
      const ok = run([...Array(MAX_REDIRECTS).fill(loop), image]);
      await expect(ok.result).resolves.toMatchObject({ status: 200 });
      const tooMany = run([...Array(MAX_REDIRECTS + 1).fill(loop), image]);
      await expect(tooMany.result).rejects.toMatchObject({
        kind: 'definitive',
        reason: 'redirect',
      });
      expect(tooMany.t.calls).toHaveLength(MAX_REDIRECTS + 1);
    });

    it('un destino no público tras la redirección es transitorio (el lookup valida cada conexión)', async () => {
      const { result } = run([
        redirect(301, 'https://www.castrol.com/a.jpg'),
        { netError: true, errorCode: 'ENOTPUBLIC' },
      ]);
      await expect(result).rejects.toMatchObject({
        kind: 'transient',
        reason: 'not-public',
      });
    });

    it('el tiempo cuenta para la descarga entera, no por salto', async () => {
      jest.useFakeTimers();
      try {
        // El 301 llega al 60 % del tiempo y el segundo salto tardaría otro 50 %: debe agotarse en
        // `timeoutMs` (50 ms), no en 30 + 50.
        const t = delayedSequence([
          {
            delay: 30,
            response: redirect(301, 'https://www.castrol.com/a.jpg'),
          },
          { delay: 25, response: image },
        ]);
        const result = downloadLimited('https://castrol.com/a.jpg', HOSTS, {
          request: t.request,
        });
        const outcome = result.catch((e: unknown) => e);
        await jest.advanceTimersByTimeAsync(30);
        expect(t.calls).toHaveLength(2);
        await jest.advanceTimersByTimeAsync(20);
        await expect(outcome).resolves.toMatchObject({
          kind: 'transient',
          reason: 'timeout',
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('el tope de tamaño se aplica a la respuesta final', async () => {
      const { result } = run([
        redirect(301, 'https://www.castrol.com/a.jpg'),
        { status: 200, chunks: [Buffer.alloc(101)] },
      ]);
      await expect(result).rejects.toMatchObject({
        kind: 'definitive',
        reason: 'too-large',
      });
    });
  });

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

describe('downloadLimited con prefijo de ruta (D-490)', () => {
  const PREFIXED = {
    ...OPTIONS,
    allowedHosts: parseAllowedTargets('s3.amazonaws.com/oats.packshots/'),
  };
  const HOST = 'https://s3.amazonaws.com';
  const image: FakeResponse = {
    status: 200,
    headers: { 'content-type': 'image/png' },
    chunks: [Buffer.from('img')],
  };
  const redirect = (location: string): FakeResponse => ({
    status: 302,
    headers: { location },
  });
  const run = (url: string, responses: FakeResponse[] = [image]) => {
    const t = sequenceTransport(responses);
    return {
      t,
      result: downloadLimited(url, PREFIXED, { request: t.request }),
    };
  };

  it('URL inicial dentro del prefijo: se descarga', async () => {
    const { t, result } = run(`${HOST}/oats.packshots/shell/a.png`);
    expect((await result).body.toString()).toBe('img');
    expect(t.calls[0]).toMatchObject({
      hostname: 's3.amazonaws.com',
      path: '/oats.packshots/shell/a.png',
    });
  });

  it.each([
    '/otro-bucket/a.png',
    '/oats.packshots-otro/a.png',
    '/oats.packshots/../otro/a.png',
    '/oats.packshots/%2e%2e/otro/a.png',
    '/oats.packshots%2f..%2fotro/a.png',
    '/oats.packshots//a.png',
    '/',
  ])(
    'URL inicial fuera o sospechosa %s: definitiva (host) y sin red',
    async (path) => {
      const { t, result } = run(`${HOST}${path}`);
      await expect(result).rejects.toMatchObject({
        kind: 'definitive',
        reason: 'host',
      });
      expect(t.calls).toHaveLength(0);
    },
  );

  it('redirección dentro del prefijo (relativa y absoluta): se sigue', async () => {
    for (const location of [
      '/oats.packshots/shell/b.png',
      `${HOST}/oats.packshots/shell/b.png`,
    ]) {
      const { t, result } = run(`${HOST}/oats.packshots/a.png`, [
        redirect(location),
        image,
      ]);
      expect((await result).body.toString()).toBe('img');
      expect(t.calls[1].path).toBe('/oats.packshots/shell/b.png');
    }
  });

  it.each([
    '/otro-bucket/a.png',
    '/oats.packshots-otro/a.png',
    '../otro/a.png',
    '/oats.packshots/%2e%2e/otro/a.png',
    `${HOST}/oats.packshots/..%2fotro/a.png`,
    `${HOST}//oats.packshots/a.png`,
  ])(
    'redirección a %s (mismo host, fuera del prefijo): transitoria redirect-host y no se sigue',
    async (location) => {
      const { t, result } = run(`${HOST}/oats.packshots/a.png`, [
        redirect(location),
        image,
      ]);
      await expect(result).rejects.toMatchObject({
        kind: 'transient',
        reason: 'redirect-host',
      });
      expect(t.calls).toHaveLength(1);
    },
  );

  it('redirección a otro host: transitoria redirect-host; a una IP literal o http, definitiva', async () => {
    const other = run(`${HOST}/oats.packshots/a.png`, [
      redirect('https://evil.example.net/oats.packshots/a.png'),
      image,
    ]);
    await expect(other.result).rejects.toMatchObject({
      kind: 'transient',
      reason: 'redirect-host',
    });
    for (const location of [
      'https://169.254.169.254/oats.packshots/a.png',
      'http://s3.amazonaws.com/oats.packshots/a.png',
    ]) {
      const { t, result } = run(`${HOST}/oats.packshots/a.png`, [
        redirect(location),
        image,
      ]);
      await expect(result).rejects.toMatchObject({
        kind: 'definitive',
        reason: 'redirect',
      });
      expect(t.calls).toHaveLength(1);
    }
  });

  it('una entrada solo host sigue admitiendo cualquier ruta y redirección dentro del host', async () => {
    const t = sequenceTransport([redirect('/otra/ruta/b.png'), image]);
    const result = await downloadLimited(
      'https://img.example.com/a/../c.png',
      OPTIONS,
      { request: t.request },
    );
    expect(result.body.toString()).toBe('img');
    expect(t.calls[1].path).toBe('/otra/ruta/b.png');
  });
});
