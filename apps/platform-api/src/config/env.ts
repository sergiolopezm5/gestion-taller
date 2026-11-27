import {
  KeyringError,
  loadSigningMaterial,
  SigningMaterial,
} from '../contract/signing/keyring';

/**
 * Validación del entorno al arrancar. Sin valores por defecto para los secretos:
 * si falta uno o es un marcador (CAMBIAR_...), el proceso termina con exit != 0.
 */
export interface Env {
  databaseUrl: string;
  /** Clave AES-256-GCM (32 bytes). */
  totpEncryptionKey: Buffer;
  /** Secreto HMAC de los tokens de sesión (>= 32 bytes). */
  sessionSecret: string;
  port: number;
  host: string;
  /** Puerto del listener público de `/v1` (distinto del del panel). */
  publicPort: number;
}

export class EnvError extends Error {}

const PLACEHOLDER = /^CAMBIAR/i;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function required(source: NodeJS.ProcessEnv, name: string): string {
  const value = (source[name] ?? '').trim();
  if (!value) throw new EnvError(`Falta la variable de entorno ${name}.`);
  if (PLACEHOLDER.test(value)) {
    throw new EnvError(`${name} tiene un valor de ejemplo (CAMBIAR_...).`);
  }
  return value;
}

/** Clave de firma + `kid` + llavero cruzados. Solo la usa la app pública `/v1`. */
export function loadSigning(
  source: NodeJS.ProcessEnv = process.env,
): SigningMaterial {
  const keyFile = required(source, 'PLATFORM_SIGNING_KEY_FILE');
  const kid = required(source, 'PLATFORM_SIGNING_KID');
  const keyring = required(source, 'PLATFORM_KEYRING_FILE');
  try {
    return loadSigningMaterial(keyFile, kid, keyring, {
      allowTestKey: source.PLATFORM_ALLOW_TEST_SIGNING_KEY === '1',
    });
  } catch (error) {
    if (error instanceof KeyringError) throw new EnvError(error.message);
    throw error;
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const databaseUrl = required(source, 'DATABASE_URL');
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    throw new EnvError('DATABASE_URL debe ser una URL postgresql://.');
  }

  const rawKey = required(source, 'TEAM_TOTP_ENCRYPTION_KEY');
  const totpEncryptionKey = BASE64.test(rawKey)
    ? Buffer.from(rawKey, 'base64')
    : Buffer.alloc(0);
  if (totpEncryptionKey.length !== 32) {
    throw new EnvError(
      'TEAM_TOTP_ENCRYPTION_KEY debe ser base64 de exactamente 32 bytes.',
    );
  }

  const sessionSecret = required(source, 'TEAM_SESSION_SECRET');
  if (Buffer.byteLength(sessionSecret, 'utf8') < 32) {
    throw new EnvError('TEAM_SESSION_SECRET debe tener al menos 32 bytes.');
  }

  const portRaw = (source.PORT ?? '').trim();
  const port = portRaw ? Number(portRaw) : 3000;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new EnvError('PORT no es válido.');
  }

  // Sin valores por defecto: el listener público y la firma son obligatorios.
  const publicPort = Number(required(source, 'PLATFORM_PUBLIC_PORT'));
  if (!Number.isInteger(publicPort) || publicPort < 1 || publicPort > 65535) {
    throw new EnvError('PLATFORM_PUBLIC_PORT no es válido.');
  }
  if (publicPort === port) {
    throw new EnvError('PLATFORM_PUBLIC_PORT debe ser distinto de PORT.');
  }
  // Valida la firma en el arranque (exit 1), pero la privada NO viaja en `Env`: el panel no
  // debe poder inyectarla. La carga el módulo de la app de contrato (`loadSigning`).
  loadSigning(source);

  return {
    databaseUrl,
    totpEncryptionKey,
    sessionSecret,
    port,
    host: (source.HOST ?? '').trim() || '0.0.0.0',
    publicPort,
  };
}
