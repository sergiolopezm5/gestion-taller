import { randomBytes } from 'crypto';

export class ArgsError extends Error {}

export const MIN_PASSWORD_LENGTH = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type RawFlags = Map<string, string | true>;

/** Convierte `--flag valor` y `--flag` (booleano) en un mapa. Rechaza lo desconocido. */
function readFlags(
  argv: string[],
  valueFlags: string[],
  boolFlags: string[],
): RawFlags {
  const flags: RawFlags = new Map();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      throw new ArgsError(`Argumento inesperado: ${token}`);
    }
    const name = token.slice(2);
    if (boolFlags.includes(name)) {
      flags.set(name, true);
    } else if (valueFlags.includes(name)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new ArgsError(`Falta el valor de --${name}.`);
      }
      flags.set(name, value);
      i++;
    } else {
      throw new ArgsError(`Opción desconocida: --${name}`);
    }
  }
  return flags;
}

export interface CreateTenantArgs {
  name: string;
  email: string;
  displayName?: string;
  askPassword: boolean;
}

export function parseCreateTenantArgs(argv: string[]): CreateTenantArgs {
  // --password no existe a propósito: la contraseña nunca va por argumento.
  const flags = readFlags(
    argv,
    ['name', 'email', 'display-name'],
    ['ask-password'],
  );
  const name = String(flags.get('name') ?? '').trim();
  const email = String(flags.get('email') ?? '').trim();
  const displayName = String(flags.get('display-name') ?? '').trim();

  if (!name) throw new ArgsError('Falta --name "<nombre del taller>".');
  if (name.length > 120) {
    throw new ArgsError(
      'El nombre del taller no puede superar 120 caracteres.',
    );
  }
  if (!email) throw new ArgsError('Falta --email <email del propietario>.');
  if (!EMAIL_RE.test(email)) throw new ArgsError('El email no es válido.');

  return {
    name,
    email,
    displayName: displayName || undefined,
    askPassword: flags.get('ask-password') === true,
  };
}

export function validatePassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ArgsError(
      `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
    );
  }
}

/** Contraseña aleatoria de 24 caracteres (18 bytes, base64url). */
export function generatePassword(): string {
  return randomBytes(18).toString('base64url');
}

export type SetFeaturesArgs =
  | { mode: 'list' }
  | {
      mode: 'set';
      tenantId: string;
      plateLookup?: boolean;
      voiceAi?: boolean;
      fluidsLookup?: boolean;
    };

function parseOnOff(flags: RawFlags, name: string): boolean | undefined {
  const value = flags.get(name);
  if (value === undefined) return undefined;
  if (value !== 'on' && value !== 'off') {
    throw new ArgsError(`--${name} debe ser "on" o "off".`);
  }
  return value === 'on';
}

export function parseSetFeaturesArgs(argv: string[]): SetFeaturesArgs {
  const flags = readFlags(
    argv,
    ['tenant', 'plate-lookup', 'voice-ai', 'fluids-lookup'],
    ['list'],
  );

  if (flags.get('list') === true) {
    if (flags.size > 1) {
      throw new ArgsError('--list no se combina con otras opciones.');
    }
    return { mode: 'list' };
  }

  const tenantId = String(flags.get('tenant') ?? '').trim();
  if (!tenantId) throw new ArgsError('Falta --tenant <id>.');
  const plateLookup = parseOnOff(flags, 'plate-lookup');
  const voiceAi = parseOnOff(flags, 'voice-ai');
  const fluidsLookup = parseOnOff(flags, 'fluids-lookup');
  if (
    plateLookup === undefined &&
    voiceAi === undefined &&
    fluidsLookup === undefined
  ) {
    throw new ArgsError(
      'Indica al menos --plate-lookup <on|off>, --voice-ai <on|off> o --fluids-lookup <on|off>.',
    );
  }
  return { mode: 'set', tenantId, plateLookup, voiceAi, fluidsLookup };
}

export interface AppKeyArgs {
  tenantId: string;
}

/** `--rotate <tenantId>`: la rotación es la única operación y hay que pedirla de forma explícita. */
export function parseAppKeyArgs(argv: string[]): AppKeyArgs {
  const flags = readFlags(argv, ['rotate'], []);
  const tenantId = String(flags.get('rotate') ?? '').trim();
  if (!tenantId) throw new ArgsError('Falta --rotate <tenantId>.');
  return { tenantId };
}
