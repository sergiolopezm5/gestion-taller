import { LookupAddress } from 'node:dns';
import {
  createPublicOnlyLookup,
  isPublicAddress,
  PublicLookup,
} from './public-address';

describe('isPublicAddress', () => {
  it.each([
    '8.8.8.8',
    '93.184.216.34',
    '172.32.0.1',
    '100.128.0.1',
    '2606:4700:4700::1111',
    '::ffff:8.8.8.8',
  ])('%s es pública', (ip) => expect(isPublicAddress(ip)).toBe(true));

  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.0.0.1',
    '192.0.2.1',
    '192.168.1.1',
    '198.18.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:10.0.0.1',
    '64:ff9b::7f00:1',
    '100::1',
    '2001:db8::1',
    '2002:7f00:1::1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    'fe80::1%eth0',
    '::ffff:0:7f00:1',
    '::ffff:0:8.8.8.8',
    '64:ff9b:1::1',
    'fec0::1',
    '2001::1',
    '2001:0:4136:e378:8000:63bf:3fff:fdd2',
    '3fff::1',
    '5f00::1',
    '1000::1',
    '4000::1',
    'e000::1',
    'no-es-una-ip',
    '',
  ])('%s no es pública', (ip) => expect(isPublicAddress(ip)).toBe(false));
});

describe('createPublicOnlyLookup', () => {
  const resolverOf = (addresses: LookupAddress[]) =>
    jest.fn(async () => addresses);

  const call = (lookup: PublicLookup, options: object | number) =>
    new Promise<{ err: any; address?: any; family?: number }>((resolve) =>
      lookup('host.example', options as never, (err, address, family) =>
        resolve({ err, address, family }),
      ),
    );

  it('forma simple: devuelve la primera dirección', async () => {
    const lookup = createPublicOnlyLookup(
      resolverOf([{ address: '8.8.8.8', family: 4 }]),
    );
    expect(await call(lookup, {})).toEqual({
      err: null,
      address: '8.8.8.8',
      family: 4,
    });
  });

  it('forma all:true (Node 20 con autoSelectFamily): devuelve la lista', async () => {
    const list: LookupAddress[] = [
      { address: '2606:4700:4700::1111', family: 6 },
      { address: '8.8.8.8', family: 4 },
    ];
    const lookup = createPublicOnlyLookup(resolverOf(list));
    expect(await call(lookup, { all: true })).toMatchObject({
      err: null,
      address: list,
    });
  });

  it('rechaza si alguna dirección no es pública, en las dos formas', async () => {
    const lookup = createPublicOnlyLookup(
      resolverOf([
        { address: '8.8.8.8', family: 4 },
        { address: '10.0.0.1', family: 4 },
      ]),
    );
    expect((await call(lookup, {})).err?.code).toBe('ENOTPUBLIC');
    expect((await call(lookup, { all: true })).err?.code).toBe('ENOTPUBLIC');
  });

  it('rechaza una IPv6 mapeada a una IPv4 privada y una respuesta vacía', async () => {
    const mapped = createPublicOnlyLookup(
      resolverOf([{ address: '::ffff:192.168.0.1', family: 6 }]),
    );
    expect((await call(mapped, {})).err?.code).toBe('ENOTPUBLIC');
    const empty = createPublicOnlyLookup(resolverOf([]));
    expect((await call(empty, {})).err?.code).toBe('ENOTPUBLIC');
  });

  it('propaga el error del resolvedor y pasa la familia pedida', async () => {
    const resolver = jest.fn(async () => {
      throw Object.assign(new Error('x'), { code: 'ENOTFOUND' });
    });
    const lookup = createPublicOnlyLookup(resolver);
    expect((await call(lookup, 6)).err?.code).toBe('ENOTFOUND');
    expect(resolver).toHaveBeenCalledWith('host.example', 6);
  });

  it.each([
    ['IPv4 privada', '192.168.1.10', 4],
    ['IPv4 de bucle', '127.0.0.1', 4],
    ['IPv4 de enlace local (metadatos de la nube)', '169.254.169.254', 4],
    ['IPv6 de bucle', '::1', 6],
    ['IPv6 de enlace local', 'fe80::1', 6],
    ['IPv6 única local', 'fd00::1', 6],
    ['IPv6 mapeada a IPv4 privada', '::ffff:10.0.0.5', 6],
    ['IPv6 mapeada en hexadecimal', '::ffff:c0a8:0101', 6],
  ])(
    '%s: ENOTPUBLIC en la forma simple y en all:true',
    async (_n, address, family) => {
      const lookup = createPublicOnlyLookup(resolverOf([{ address, family }]));
      for (const options of [{}, { all: true }, family, { family }]) {
        const result = await call(lookup, options);
        expect(result.err?.code).toBe('ENOTPUBLIC');
        expect(result.address).toBeUndefined();
      }
    },
  );
});
