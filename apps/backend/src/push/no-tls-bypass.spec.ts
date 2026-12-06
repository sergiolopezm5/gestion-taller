import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';

/** Recorre `src/` (SEC-38): en el servidor no se desactiva nunca la verificación TLS. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|js)$/.test(name) ? [path] : [];
  });
}

describe('TLS verificado en el servidor (SEC-38)', () => {
  it('ningún fichero de src/ desactiva la verificación de certificados', () => {
    // Las cadenas prohibidas se construyen para que este fichero no se detecte a sí mismo.
    const banned = [
      ['reject', 'Unauthorized'].join(''),
      ['NODE_TLS_REJECT', 'UNAUTHORIZED'].join('_'),
    ];
    const root = resolve(__dirname, '..');
    const offenders = sources(root)
      .filter((file) => file !== __filename)
      .filter((file) => {
        const text = readFileSync(file, 'utf8');
        return banned.some((word) => text.includes(word));
      });
    expect(offenders).toEqual([]);
  });
});
