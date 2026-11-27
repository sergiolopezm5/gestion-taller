/**
 * Genera un par Ed25519 para firmar el estado deseado.
 *
 *   pnpm signing:generate --kid p-2026-1 --out /ruta/signing.pem [--status active|next]
 *
 * - Escribe la clave PRIVADA (PEM PKCS8) en --out con modo 0400, y falla si el fichero ya existe.
 * - Muestra el `kid`, la clave pública (el `x` de un JWK) y la entrada lista para pegar en
 *   `contracts/platform/keyring.json`. NUNCA imprime la privada.
 * - La clave "next" se genera igual y se guarda FUERA DE LÍNEA; solo su entrada va al llavero.
 */
import { generateKeyPairSync } from 'node:crypto';
import { closeSync, openSync, writeSync } from 'node:fs';
import { resolve } from 'node:path';

export class SigningArgsError extends Error {}

export interface SigningArgs {
  kid: string;
  out: string;
  status: 'active' | 'next';
}

export function parseSigningArgs(argv: string[]): SigningArgs {
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      throw new SigningArgsError(`Argumento inesperado: ${token}`);
    }
    const name = token.slice(2);
    if (!['kid', 'out', 'status'].includes(name)) {
      throw new SigningArgsError(`Opción desconocida: --${name}`);
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new SigningArgsError(`Falta el valor de --${name}.`);
    }
    values.set(name, value);
    i++;
  }
  const kid = values.get('kid') ?? '';
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(kid)) {
    throw new SigningArgsError('Falta --kid (1-64 caracteres: letras, números, . _ -).');
  }
  const out = values.get('out');
  if (!out) throw new SigningArgsError('Falta --out <ruta de la clave privada>.');
  const status = values.get('status') ?? 'active';
  if (status !== 'active' && status !== 'next') {
    throw new SigningArgsError('--status debe ser active o next.');
  }
  return { kid, out: resolve(out), status };
}

export function generateSigningKey(args: SigningArgs) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  // 'wx': falla si existe (no se pisa una clave). Modo 0400 desde la creación, sin ventana abierta.
  const fd = openSync(args.out, 'wx', 0o400);
  try {
    writeSync(fd, pem);
  } finally {
    closeSync(fd);
  }
  const x = publicKey.export({ format: 'jwk' }).x as string;
  return {
    kid: args.kid,
    publicKey: x,
    entry: {
      kid: args.kid,
      alg: 'EdDSA',
      publicKey: x,
      status: args.status,
      notBefore: new Date().toISOString(),
    },
  };
}

if (require.main === module) {
  try {
    const args = parseSigningArgs(process.argv.slice(2));
    const result = generateSigningKey(args);
    console.log(`kid:        ${result.kid}`);
    console.log(`publicKey:  ${result.publicKey}`);
    console.log(`privada:    ${args.out} (modo 0400; no se muestra)`);
    console.log('\nEntrada para contracts/platform/keyring.json:');
    console.log(JSON.stringify(result.entry, null, 2));
  } catch (error) {
    const known = error instanceof SigningArgsError;
    const code = (error as NodeJS.ErrnoException).code;
    console.error(
      known
        ? error.message
        : code === 'EEXIST'
          ? 'El fichero de salida ya existe: no se sobrescribe una clave.'
          : `No se pudo generar la clave (${code ?? 'error'}).`,
    );
    process.exit(1);
  }
}
