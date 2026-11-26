/** Una contraseña temporal caduca a las 72 horas. */
export const TEMPORARY_PASSWORD_TTL_MS = 72 * 60 * 60_000;

export function temporaryPasswordExpiry(now = new Date()): Date {
  return new Date(now.getTime() + TEMPORARY_PASSWORD_TTL_MS);
}
