import { promises as dnsPromises } from 'node:dns';
import type { LookupAddress, LookupOptions } from 'node:dns';
import { BlockList, isIP } from 'node:net';

/**
 * Direcciones que no son de Internet público: privadas, de bucle, de enlace local, compartidas
 * (CGNAT), de documentación, multicast y reservadas. Es la base de la protección SSRF de las
 * descargas a terceros (T-0084, SEC-58).
 */
const NON_PUBLIC = new BlockList();
const V4: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];
for (const [net, prefix] of V4) NON_PUBLIC.addSubnet(net, prefix, 'ipv4');
// `::ffff:0:0/96` (mapeadas y SIIT) no va aquí: `BlockList` mapea las IPv4 a esa red. Las mapeadas se
// resuelven con su IPv4 y las SIIT (`::ffff:0:a.b.c.d`) caen fuera de `2000::/3`.
const V6: Array<[string, number]> = [
  ['::', 96], // no especificada, bucle y compatibles con IPv4
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48], // traducción local (RFC 8215)
  ['100::', 64],
  ['2001::', 32], // Teredo
  ['2001:db8::', 32],
  ['3fff::', 20], // documentación
  ['5f00::', 16], // SRv6 SIDs
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10], // site-local obsoleta
  ['ff00::', 8],
];
for (const [net, prefix] of V6) NON_PUBLIC.addSubnet(net, prefix, 'ipv6');

const MAPPED_V4 = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/;

/** IPv4 dentro de una IPv6 mapeada (`::ffff:a.b.c.d` o `::ffff:xxxx:xxxx`), o null. */
function canonicalIPv6(ip: string): string | null {
  try {
    return new URL(`http://[${ip}]`).hostname.slice(1, -1);
  } catch {
    return null;
  }
}

function mappedIPv4(ip: string): string | null {
  const canonical = canonicalIPv6(ip);
  if (!canonical) return null;
  const match = MAPPED_V4.exec(canonical);
  if (!match) return null;
  const high = parseInt(match[1], 16);
  const low = parseInt(match[2], 16);
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

/** `true` solo si `ip` es una dirección IPv4 o IPv6 literal de Internet público. */
export function isPublicAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 0 || ip.includes('%')) return false;
  if (version === 4) return !NON_PUBLIC.check(ip, 'ipv4');
  const mapped = mappedIPv4(ip);
  if (mapped) return !NON_PUBLIC.check(mapped, 'ipv4');
  // Solo unicast global (`2000::/3`): todo lo demás es reservado aunque no esté en la lista.
  const canonical = canonicalIPv6(ip);
  if (
    !canonical ||
    (parseInt(canonical.split(':')[0] || '0', 16) & 0xe000) !== 0x2000
  )
    return false;
  return !NON_PUBLIC.check(ip, 'ipv6');
}

export type AddressResolver = (
  hostname: string,
  family: number,
) => Promise<LookupAddress[]>;

const systemResolver: AddressResolver = (hostname, family) =>
  dnsPromises.lookup(hostname, { all: true, family, verbatim: true });

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address?: string | LookupAddress[],
  family?: number,
) => void;

export type PublicLookup = (
  hostname: string,
  options: LookupOptions | number | LookupCallback,
  callback?: LookupCallback,
) => void;

/**
 * `lookup` para `https.request`/`net`: resuelve el nombre y **rechaza si alguna** de las
 * direcciones no es pública. La IP que se valida es la misma a la que se conecta (no hay una
 * segunda resolución), así que no hay ventana de rebinding de DNS. Admite las dos formas de
 * respuesta: una dirección (`all` falso) y la lista (`all: true`, que Node 20 usa con
 * `autoSelectFamily`). El resolvedor es inyectable para los tests.
 */
export function createPublicOnlyLookup(
  resolver: AddressResolver = systemResolver,
): PublicLookup {
  return (hostname, optionsOrCallback, maybeCallback) => {
    const callback = (
      typeof optionsOrCallback === 'function'
        ? optionsOrCallback
        : maybeCallback
    ) as LookupCallback;
    const options: LookupOptions =
      typeof optionsOrCallback === 'function'
        ? {}
        : typeof optionsOrCallback === 'number'
          ? { family: optionsOrCallback }
          : optionsOrCallback;
    const family =
      options.family === 4 || options.family === 6 ? options.family : 0;
    resolver(hostname, family).then(
      (addresses) => {
        if (
          addresses.length === 0 ||
          !addresses.every((a) => isPublicAddress(a.address))
        ) {
          const error: NodeJS.ErrnoException = new Error('Destino no público');
          error.code = 'ENOTPUBLIC';
          callback(error);
          return;
        }
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      },
      (error: NodeJS.ErrnoException) => callback(error),
    );
  };
}

export const publicOnlyLookup: PublicLookup = createPublicOnlyLookup();
