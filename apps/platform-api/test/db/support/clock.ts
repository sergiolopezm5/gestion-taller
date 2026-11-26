/**
 * Reloj controlado: solo se falsea `Date` (el resto de temporizadores sigue real,
 * así bcrypt, Prisma y supertest no se enteran). Todo el tiempo de la API
 * (caducidad de sesión, reauth, bloqueos, TOTP) sale de `Date.now()`.
 */
const REAL = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

export const TOTP_PERIOD_MS = 30_000;

/** Mitad del paso TOTP indicado: lejos de los bordes para que no haya carreras. */
export function stepMid(step: number) {
  return step * TOTP_PERIOD_MS + TOTP_PERIOD_MS / 2;
}

export const clock = {
  /** Arranca en la mitad del paso TOTP actual. */
  start() {
    const step = Math.floor(Date.now() / TOTP_PERIOD_MS);
    jest.useFakeTimers({ doNotFake: [...REAL] as any, now: stepMid(step) });
  },
  stop() {
    jest.useRealTimers();
  },
  advance(ms: number) {
    jest.setSystemTime(Date.now() + ms);
  },
  /** Salta (solo hacia delante) a la mitad del paso TOTP indicado. */
  toStep(step: number) {
    const target = stepMid(step);
    if (target < Date.now()) throw new Error('El reloj de test solo avanza.');
    jest.setSystemTime(target);
  },
  step() {
    return Math.floor(Date.now() / TOTP_PERIOD_MS);
  },
};
