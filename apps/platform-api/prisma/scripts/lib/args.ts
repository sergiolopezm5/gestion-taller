import { randomBytes } from 'crypto';

export class ArgsError extends Error {}

export const MIN_PASSWORD_LENGTH = 12;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CreateOwnerArgs {
  email: string;
  name: string;
  askPassword: boolean;
  forceAdditional: boolean;
}

/** `--email x --name y [--ask-password] [--force-additional]`. Sin --password a propósito. */
export function parseCreateOwnerArgs(argv: string[]): CreateOwnerArgs {
  const values = new Map<string, string>();
  const bools = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      throw new ArgsError(`Argumento inesperado: ${token}`);
    }
    const name = token.slice(2);
    if (name === 'ask-password' || name === 'force-additional') {
      bools.add(name);
    } else if (name === 'email' || name === 'name') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new ArgsError(`Falta el valor de --${name}.`);
      }
      values.set(name, value);
      i++;
    } else {
      throw new ArgsError(`Opción desconocida: --${name}`);
    }
  }
  const email = (values.get('email') ?? '').trim();
  const name = (values.get('name') ?? '').trim();
  if (!email) throw new ArgsError('Falta --email <email>.');
  if (!EMAIL_RE.test(email)) throw new ArgsError('El email no es válido.');
  if (!name) throw new ArgsError('Falta --name "<nombre>".');
  if (name.length > 120) {
    throw new ArgsError('El nombre no puede superar 120 caracteres.');
  }
  return {
    email,
    name,
    askPassword: bools.has('ask-password'),
    forceAdditional: bools.has('force-additional'),
  };
}

export function validatePassword(password: string): void {
  if (
    password.length < MIN_PASSWORD_LENGTH ||
    Buffer.byteLength(password, 'utf8') > 72
  ) {
    throw new ArgsError(
      `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres y como máximo 72 bytes.`,
    );
  }
}

/** Contraseña aleatoria de 24 caracteres (18 bytes, base64url). */
export function generatePassword(): string {
  return randomBytes(18).toString('base64url');
}
