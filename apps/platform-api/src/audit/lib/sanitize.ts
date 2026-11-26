const SENSITIVE_KEY =
  /pass|secret|token|hash|recover|totp|otp|cookie|authoriz|credential|key|pin\b|cvv/i;
const REDACTED = '[FILTRADO]';
const MAX_DEPTH = 5;
const MAX_STRING = 500;

/** Quita secretos y recorta el valor antes de guardarlo en la auditoría. */
export function sanitizeForAudit(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return undefined;
  if (depth > MAX_DEPTH) return '[PROFUNDIDAD]';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForAudit(item, depth + 1) ?? null);
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      // Un booleano (totpEnabled, mustChangePassword...) no puede contener un secreto.
      if (SENSITIVE_KEY.test(key) && typeof inner !== 'boolean') {
        out[key] = REDACTED;
        continue;
      }
      const clean = sanitizeForAudit(inner, depth + 1);
      if (clean !== undefined) out[key] = clean;
    }
    return out;
  }
  return undefined;
}
