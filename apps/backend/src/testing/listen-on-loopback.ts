/**
 * Setup de Jest (`setupFiles`): ningún servidor de test escucha en el comodín.
 *
 * supertest, con `request(app.getHttpServer())` sobre una app sin arrancar,
 * abre un servidor por petición con `listen(0)` —que en Node escucha en el
 * comodín `[::]`— y conecta a `127.0.0.1:<puerto>`. En macOS, con varios
 * workers de Jest en paralelo, esa conexión la contesta a veces el servidor de
 * otro proceso: 404, 401 o 400 «imposibles» que pasan al lanzar la suite sola
 * (T-0041). Escuchando en la misma dirección a la que se conecta, el puerto es
 * exclusivo y no hay cruce.
 *
 * No se puede corregir aquí poniendo el host: con host, `listen` resuelve la
 * dirección de forma asíncrona y supertest lee `address()` justo después. Por
 * eso este setup falla en voz alta, y cada spec HTTP arranca la app una vez con
 * `await app.listen(0, LOOPBACK_HOST)` (en lugar de `app.init()`); supertest
 * usa entonces ese servidor y no abre otros.
 */
import { Server } from 'net';

export const LOOPBACK_HOST = '127.0.0.1';

export const WILDCARD_LISTEN_ERROR =
  'Servidor de test escuchando en el comodín: arranca la app con ' +
  "`await app.listen(0, '127.0.0.1')` en lugar de `app.init()` " +
  '(supertest abriría un puerto por petición y, con workers en paralelo, ' +
  'contesta otro proceso; ver src/testing/listen-on-loopback.ts, T-0041).';

/** ¿Esta llamada a `listen` escucharía en el comodín? */
export function listensOnWildcard(args: unknown[]): boolean {
  const [first, second] = args;
  if (first === undefined || typeof first === 'function') return true;
  if (
    typeof first === 'number' ||
    (typeof first === 'string' && /^\d+$/.test(first))
  ) {
    return typeof second !== 'string';
  }
  if (first !== null && typeof first === 'object') {
    const o = first as { port?: unknown; host?: unknown; path?: unknown };
    return o.port !== undefined && !o.host && !o.path;
  }
  return false;
}

const PATCHED = Symbol.for('gestion-taller.listen-on-loopback');
const proto = Server.prototype as Server & { [PATCHED]?: boolean };

if (!proto[PATCHED]) {
  const original = proto.listen;
  proto.listen = function listen(this: Server, ...args: unknown[]) {
    if (listensOnWildcard(args)) throw new Error(WILDCARD_LISTEN_ERROR);
    return original.apply(this, args as Parameters<Server['listen']>);
  } as Server['listen'];
  proto[PATCHED] = true;
}
