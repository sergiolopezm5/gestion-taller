import { EventEmitter } from 'node:events';

/**
 * Apoyo solo para tests de imágenes de fluidos: un `https.request` falso que no abre sockets.
 * `respond` decide la respuesta de cada petición; `gate` retiene todas hasta `release()`.
 */
export interface FakeImageResponse {
  status?: number;
  headers?: Record<string, string>;
  body?: Buffer;
  netError?: boolean;
}

export function fakeImageTransport(
  respond: (options: any) => FakeImageResponse,
  gated = false,
) {
  const calls: any[] = [];
  let open: () => void = () => undefined;
  const gate = gated
    ? new Promise<void>((resolve) => {
        open = resolve;
      })
    : Promise.resolve();
  const request = (options: any, cb: (res: any) => void) => {
    calls.push(options);
    const req: any = new EventEmitter();
    req.destroy = jest.fn();
    req.end = () => {
      void gate.then(() => {
        const response = respond(options);
        setImmediate(() => {
          if (response.netError) {
            req.emit('error', new Error('ECONNRESET'));
            return;
          }
          const res: any = new EventEmitter();
          res.statusCode = response.status ?? 200;
          res.headers = response.headers ?? { 'content-type': 'image/png' };
          res.destroy = jest.fn();
          cb(res);
          setImmediate(() => {
            if (response.body) res.emit('data', response.body);
            res.emit('end');
          });
        });
      });
    };
    return req;
  };
  return { request: request as never, calls, release: open };
}
