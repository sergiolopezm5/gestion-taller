/** Zona horaria IANA válida (ej. Europe/Madrid). */
export function isValidTimezone(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 64) return false;
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/.test(value)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('es-ES', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const WINDOW = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

/** Ventana de actualización `HH:MM-HH:MM` con inicio distinto de fin (puede cruzar la medianoche). */
export function isValidUpdateWindow(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const match = WINDOW.exec(value);
  if (!match) return false;
  return `${match[1]}:${match[2]}` !== `${match[3]}:${match[4]}`;
}
