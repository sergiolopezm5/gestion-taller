import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * Prepara la BD de pruebas: migrate reset (como dueño) + login del rol
 * platform_runtime. Deja en el entorno las dos URLs que usan los tests.
 *
 * Necesita TEST_DATABASE_URL: una BD vacía y DESECHABLE (se borra entera),
 * con un usuario que pueda crear roles. Lo normal es lanzarlo con
 * `pnpm test:e2e:db`, que levanta un contenedor y la rellena.
 */
export const RUNTIME_PASSWORD = 'test-runtime-password-0123456789';

export default function globalSetup() {
  const ownerUrl = process.env.TEST_DATABASE_URL;
  if (!ownerUrl) {
    throw new Error(
      'Falta TEST_DATABASE_URL. Usa `pnpm test:e2e:db` (levanta un Postgres desechable) o define la variable.',
    );
  }
  const url = new URL(ownerUrl);
  const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(
    url.hostname,
  );
  if (!local && process.env.TEST_DATABASE_ALLOW_REMOTE !== '1') {
    throw new Error(
      `TEST_DATABASE_URL apunta a ${url.hostname}: se borraría esa BD. Si es desechable, define TEST_DATABASE_ALLOW_REMOTE=1.`,
    );
  }

  const root = join(__dirname, '..', '..');
  const env = {
    ...process.env,
    DATABASE_URL: ownerUrl,
    PLATFORM_RUNTIME_DB_PASSWORD: RUNTIME_PASSWORD,
  };
  const opts = { cwd: root, env, stdio: 'pipe' as const };
  execFileSync(
    join(root, 'node_modules', '.bin', 'prisma'),
    ['migrate', 'reset', '--force', '--skip-generate', '--skip-seed'],
    opts,
  );
  execFileSync(
    process.execPath,
    [join(root, 'prisma', 'scripts', 'grant-runtime-login.cjs')],
    opts,
  );

  const runtime = new URL(ownerUrl);
  runtime.username = 'platform_runtime';
  runtime.password = RUNTIME_PASSWORD;
  process.env.TEST_OWNER_DATABASE_URL = ownerUrl;
  process.env.TEST_RUNTIME_DATABASE_URL = runtime.toString();
}
