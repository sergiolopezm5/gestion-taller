import { Logger } from '@nestjs/common';
import {
  hostAllowed,
  parseAllowedTarget,
  parseAllowedTargets,
  targetsAllow,
} from './allowed-targets';

const allow = (list: string, raw: string) =>
  targetsAllow(parseAllowedTargets(list), raw, new URL(raw));

describe('parseAllowedTarget', () => {
  it('host solo: cadena en minúsculas', () => {
    expect(parseAllowedTarget(' WWW.Castrol.COM ')).toBe('www.castrol.com');
  });

  it('host con prefijo: segmentos sin barras; la ruta conserva mayúsculas', () => {
    expect(parseAllowedTarget('s3.amazonaws.com/oats.packshots/')).toEqual({
      host: 's3.amazonaws.com',
      pathSegments: ['oats.packshots'],
    });
    expect(parseAllowedTarget('S3.amazonaws.com/Bucket/sub')).toEqual({
      host: 's3.amazonaws.com',
      pathSegments: ['Bucket', 'sub'],
    });
  });

  it('host/ equivale al host solo; host// se rechaza', () => {
    expect(parseAllowedTarget('a.com/')).toBe('a.com');
    expect(parseAllowedTarget('a.com//')).toBeUndefined();
  });

  it.each([
    '',
    'https://a.com',
    'a.com:443',
    'user@a.com',
    'a.com/../b',
    'a.com/./b',
    'a.com/%2e%2e/b',
    'a.com/a%2Fb/',
    'a.com/a\\b/',
    'a.com/a//b/',
    'a.com/a?x=1',
    'a.com/a#x',
    '/a',
    '.a.com',
  ])('entrada inválida %j: se ignora', (entry) => {
    expect(parseAllowedTarget(entry)).toBeUndefined();
  });

  it('una lista descarta lo inválido y conserva el resto', () => {
    expect(parseAllowedTargets('a.com, ,b.com/../x,c.com/p/')).toEqual([
      'a.com',
      { host: 'c.com', pathSegments: ['p'] },
    ]);
    expect(parseAllowedTargets(undefined)).toEqual([]);
  });
});

describe('hostAllowed', () => {
  it('mira el host de cualquier tipo de entrada', () => {
    const targets = parseAllowedTargets('a.com,s3.amazonaws.com/b/');
    expect(hostAllowed(targets, 'a.com')).toBe(true);
    expect(hostAllowed(targets, 's3.amazonaws.com')).toBe(true);
    expect(hostAllowed(targets, 'evil.com')).toBe(false);
  });
});

describe('targetsAllow con prefijo de ruta', () => {
  const LIST = 's3.amazonaws.com/oats.packshots/';
  const BASE = 'https://s3.amazonaws.com';

  it.each([
    '/oats.packshots/shell/lubematch/shell/001F2651.png',
    '/oats.packshots/a.png?v=1',
  ])('dentro del prefijo: %s', (path) => {
    expect(allow(LIST, `${BASE}${path}`)).toBe(true);
  });

  it.each([
    ['otro bucket', '/otro-bucket/a.png'],
    ['prefijo hermano', '/oats.packshots-otro/a.png'],
    ['prefijo con sufijo', '/oats.packshotsX/a.png'],
    ['prefijo solo (sin nada debajo)', '/oats.packshots/'],
    ['raíz', '/'],
    ['mayúsculas distintas', '/OATS.packshots/a.png'],
    ['.. que sale', '/oats.packshots/../otro/a.png'],
    ['.. que vuelve a entrar', '/x/../oats.packshots/a.png'],
    ['%2e%2e', '/oats.packshots/%2e%2e/otro/a.png'],
    ['%2E%2E', '/oats.packshots/%2E%2E/otro/a.png'],
    ['.%2e', '/oats.packshots/.%2e/otro/a.png'],
    ['%2f', '/oats.packshots%2f..%2fotro/a.png'],
    ['%2F dentro', '/oats.packshots/a%2Fb.png'],
    ['%5c', '/oats.packshots/a%5cb.png'],
    ['barra doble', '/oats.packshots//a.png'],
    ['barra doble inicial', '//oats.packshots/a.png'],
    ['barra invertida', '/oats.packshots/..\\otro/a.png'],
    ['letra codificada', '/%6fats.packshots/a.png'],
  ])('fuera o sospechoso (%s)', (_name, path) => {
    expect(allow(LIST, `${BASE}${path}`)).toBe(false);
  });

  it('otro host con la misma ruta no casa', () => {
    expect(allow(LIST, 'https://evil.com/oats.packshots/a.png')).toBe(false);
    expect(
      allow(LIST, 'https://s3.amazonaws.com.evil.com/oats.packshots/a.png'),
    ).toBe(false);
  });

  it('el texto crudo manda: un Location relativo con .. se rechaza aunque resuelva dentro', () => {
    const current = new URL(`${BASE}/oats.packshots/a/b.png`);
    const raw = '../c.png';
    expect(
      targetsAllow(parseAllowedTargets(LIST), raw, new URL(raw, current)),
    ).toBe(false);
    const clean = '/oats.packshots/c.png';
    expect(
      targetsAllow(parseAllowedTargets(LIST), clean, new URL(clean, current)),
    ).toBe(true);
  });

  it('prefijos de varios segmentos', () => {
    const list = 's3.amazonaws.com/a/b/';
    expect(allow(list, `${BASE}/a/b/x.png`)).toBe(true);
    expect(allow(list, `${BASE}/a/x.png`)).toBe(false);
    expect(allow(list, `${BASE}/a/bb/x.png`)).toBe(false);
  });
});

describe('targetsAllow solo host (sin regresión)', () => {
  it('cualquier ruta, incluso con .. o codificaciones, como hasta ahora', () => {
    for (const path of ['/a.png', '/a/../b.png', '/a%2Fb.png', '//a.png'])
      expect(allow('img.example.com', `https://img.example.com${path}`)).toBe(
        true,
      );
    expect(allow('img.example.com', 'https://otro.example.com/a.png')).toBe(
      false,
    );
  });

  it('el host solo gana si además hay un prefijo para el mismo host', () => {
    const list = 'cdn.example.com/oats.packshots/,cdn.example.com';
    expect(allow(list, 'https://cdn.example.com/otro/a.png')).toBe(true);
  });
});

describe('hosts compartidos solo-host (se ignoran)', () => {
  it.each([
    's3.amazonaws.com',
    'S3.amazonaws.com/',
    'bucket.s3.amazonaws.com',
    'storage.googleapis.com',
    'cuenta.blob.core.windows.net',
  ])('%s sin ruta: no ensancha la lista', (entry) => {
    expect(parseAllowedTarget(entry)).toBeUndefined();
    expect(parseAllowedTargets(`img.example.com,${entry}`)).toEqual([
      'img.example.com',
    ]);
  });

  it.each([
    's3.amazonaws.com/oats.packshots/',
    'storage.googleapis.com/bucket/',
    'cuenta.blob.core.windows.net/contenedor/',
  ])('%s con ruta: vale', (entry) => {
    expect(parseAllowedTarget(entry)).toEqual(
      expect.objectContaining({ pathSegments: expect.any(Array) }),
    );
  });

  it('un host parecido pero propio no se ve afectado', () => {
    expect(parseAllowedTarget('mis3.amazonaws.com.example.com')).toBe(
      'mis3.amazonaws.com.example.com',
    );
    expect(parseAllowedTarget('s3.amazonaws.com.evil.com')).toBe(
      's3.amazonaws.com.evil.com',
    );
  });

  it('avisa una sola vez por host, recomendando host/ruta/', () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      parseAllowedTargets('otro.blob.core.windows.net');
      parseAllowedTargets('otro.blob.core.windows.net,a.com');
      const messages = warn.mock.calls.map((c) => String(c[0]));
      expect(messages).toHaveLength(1);
      expect(messages[0]).toContain('otro.blob.core.windows.net/ruta/');
    } finally {
      warn.mockRestore();
    }
  });
});
