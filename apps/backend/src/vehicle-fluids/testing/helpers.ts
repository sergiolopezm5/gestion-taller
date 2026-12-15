import { readFileSync } from 'fs';
import { join } from 'path';

/** Muestras reales (T-0071) de Castrol y TotalEnergies. */
export function fixture<T = unknown>(name: string): T {
  return JSON.parse(
    readFileSync(join(__dirname, 'fixtures', name), 'utf8'),
  ) as T;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Un JWT sin firma con el `exp` (segundos) indicado, para los tests del token. */
export function fakeJwt(expSeconds?: number): string {
  const enc = (o: unknown) =>
    Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'none' })}.${enc(expSeconds === undefined ? {} : { exp: expSeconds })}.sig`;
}

/** Muestras reales (T-0072) de los fragmentos HTML de IADA. */
export function htmlFixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf8');
}

export function htmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=UTF-8' },
  });
}
