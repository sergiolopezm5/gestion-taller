import { FluidsSourceError } from './fluid-profile.types';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Texto no vacío (recortado), o `undefined`. */
export function str(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** Número finito, o `undefined`. No convierte textos. */
export function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

/** Array, o `[]` si no lo es. */
export function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Objeto obligatorio: una forma inesperada es `BAD_RESPONSE`. */
export function expectRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new FluidsSourceError('BAD_RESPONSE');
  return value;
}

/** Array obligatorio: una forma inesperada es `BAD_RESPONSE`. */
export function expectArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new FluidsSourceError('BAD_RESPONSE');
  return value;
}
