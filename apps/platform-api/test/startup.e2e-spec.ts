import { execFileSync, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

/**
 * El proceso real (src/main.ts) no debe arrancar con una configuración incompleta.
 * Se lanza como proceso hijo con un entorno mínimo y limpio (ts-node sin
 * compilado una vez con tsc a un directorio temporal: no depende de `pnpm build`).
 * No necesita base de datos: la validación del entorno ocurre antes de conectar.
 */
const ROOT = join(__dirname, '..');
const OUT = join(ROOT, '.tmp', 'startup-dist');
const GOOD_KEY = Buffer.alloc(32, 5).toString('base64');
const GOOD_ENV: Record<string, string> = {
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/platform',
  TEAM_TOTP_ENCRYPTION_KEY: GOOD_KEY,
  TEAM_SESSION_SECRET: 'x'.repeat(48),
  PORT: '39871',
};

function boot(
  overrides: Record<string, string | undefined>,
  killAfterMs = 25_000,
) {
  const env: Record<string, string> = { PATH: process.env.PATH ?? '' };
  for (const [k, v] of Object.entries({ ...GOOD_ENV, ...overrides })) {
    if (v !== undefined) env[k] = v;
  }
  return new Promise<{ code: number | null; err: string; killed: boolean }>(
    (resolve) => {
      const child = spawn(process.execPath, [join(OUT, 'main.js')], {
        cwd: ROOT,
        env,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let err = '';
      let killed = false;
      child.stderr.on('data', (chunk) => (err += String(chunk)));
      const timer = setTimeout(() => {
        killed = true;
        child.kill('SIGKILL');
      }, killAfterMs);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, err, killed });
      });
    },
  );
}

describe('arranque de platform-api sin configuración válida', () => {
  jest.setTimeout(60_000);

  beforeAll(() => {
    rmSync(OUT, { recursive: true, force: true });
    execFileSync(
      join(ROOT, 'node_modules', '.bin', 'tsc'),
      ['-p', 'tsconfig.build.json', '--outDir', OUT, '--incremental', 'false'],
      { cwd: ROOT, stdio: 'pipe' },
    );
  }, 120_000);
  afterAll(() => rmSync(OUT, { recursive: true, force: true }));

  it.each([
    [
      'falta TEAM_TOTP_ENCRYPTION_KEY',
      { TEAM_TOTP_ENCRYPTION_KEY: undefined },
      'TEAM_TOTP_ENCRYPTION_KEY',
    ],
    [
      'TEAM_TOTP_ENCRYPTION_KEY vacía',
      { TEAM_TOTP_ENCRYPTION_KEY: '' },
      'TEAM_TOTP_ENCRYPTION_KEY',
    ],
    [
      'falta TEAM_SESSION_SECRET',
      { TEAM_SESSION_SECRET: undefined },
      'TEAM_SESSION_SECRET',
    ],
    ['falta DATABASE_URL', { DATABASE_URL: undefined }, 'DATABASE_URL'],
    [
      'TEAM_TOTP_ENCRYPTION_KEY con marcador CAMBIAR_',
      { TEAM_TOTP_ENCRYPTION_KEY: 'CAMBIAR_generar_con_openssl' },
      'TEAM_TOTP_ENCRYPTION_KEY',
    ],
    [
      'TEAM_SESSION_SECRET con marcador CAMBIAR_',
      { TEAM_SESSION_SECRET: 'CAMBIAR_'.padEnd(48, 'x') },
      'TEAM_SESSION_SECRET',
    ],
    [
      'DATABASE_URL con marcador CAMBIAR_',
      { DATABASE_URL: 'CAMBIAR_url' },
      'DATABASE_URL',
    ],
    [
      'clave TOTP de longitud incorrecta',
      { TEAM_TOTP_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') },
      'TEAM_TOTP_ENCRYPTION_KEY',
    ],
    [
      'secreto de sesión demasiado corto',
      { TEAM_SESSION_SECRET: 'corto' },
      'TEAM_SESSION_SECRET',
    ],
  ])(
    '%s: exit != 0 y dice cuál es la variable',
    async (_name, overrides, variable) => {
      const result = await boot(overrides);
      expect(result.killed).toBe(false);
      expect(result.code).toBe(1);
      expect(result.err).toContain('Configuración no válida');
      expect(result.err).toContain(variable);
    },
  );

  it('control: con el entorno completo no se queja de la configuración (solo falla al no encontrar la BD)', async () => {
    const result = await boot({});
    expect(result.err).not.toContain('Configuración no válida');
    // Sin BD en 127.0.0.1:1 el arranque termina en error, pero por la conexión, no por el entorno.
    expect(result.code).not.toBe(0);
    expect(result.err).toMatch(/connect|ECONNREFUSED|reach database|P1001/i);
  });
});
