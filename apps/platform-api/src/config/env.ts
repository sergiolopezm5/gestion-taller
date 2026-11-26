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

  return {
    databaseUrl,
    totpEncryptionKey,
    sessionSecret,
    port,
    host: (source.HOST ?? '').trim() || '0.0.0.0',
  };
}
