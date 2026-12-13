import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import * as request from 'supertest';
import {
  LOOPBACK_HOST,
  listensOnWildcard,
  WILDCARD_LISTEN_ERROR,
} from './listen-on-loopback';

describe('setup listen-on-loopback (T-0041)', () => {
  const servers: Server[] = [];
  const make = () => {
    const s = createServer((_req, res) => res.end('ok'));
    servers.push(s);
    return s;
  };
  afterEach(async () => {
    await Promise.all(
      servers
        .splice(0)
        .filter((s) => s.listening)
        .map((s) => new Promise((r) => s.close(r))),
    );
  });

  it('está registrado en jest.setupFiles (vale para todos los specs)', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pkg = require('../../package.json') as {
      jest: { setupFiles?: string[] };
    };
    expect(pkg.jest.setupFiles).toContain(
      '<rootDir>/testing/listen-on-loopback.ts',
    );
  });

  it('supertest sobre un servidor sin arrancar falla en voz alta (no escucha en el comodín)', () => {
    expect(() => request(make()).get('/')).toThrow(WILDCARD_LISTEN_ERROR);
    expect(() => make().listen(0)).toThrow(WILDCARD_LISTEN_ERROR);
  });

  it('con el servidor ya escuchando en 127.0.0.1, supertest lo usa', async () => {
    const server = make();
    await new Promise<void>((r) => server.listen(0, LOOPBACK_HOST, r));
    expect((server.address() as AddressInfo).address).toBe(LOOPBACK_HOST);
    const res = await request(server).get('/');
    expect(res.text).toBe('ok');
    expect(server.listening).toBe(true);
  });

  it('listensOnWildcard: solo cuando falta el host', () => {
    const cb = () => undefined;
    expect(listensOnWildcard([])).toBe(true);
    expect(listensOnWildcard([cb])).toBe(true);
    expect(listensOnWildcard([0])).toBe(true);
    expect(listensOnWildcard(['3000', 511, cb])).toBe(true);
    expect(listensOnWildcard([{ port: 0 }])).toBe(true);
    expect(listensOnWildcard([0, LOOPBACK_HOST, cb])).toBe(false);
    expect(listensOnWildcard([{ port: 0, host: '::1' }])).toBe(false);
    expect(listensOnWildcard([{ path: '/tmp/x.sock' }])).toBe(false);
    expect(listensOnWildcard(['/tmp/x.sock'])).toBe(false);
  });
});
