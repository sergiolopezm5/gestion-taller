import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { createApp, ownerDb, resetData, runtimeUrl } from './support/app';
import { clock } from './support/clock';
import { call } from './support/http';

const ROOT = join(__dirname, '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const SCRIPT = join(ROOT, 'prisma', 'scripts', 'create-owner.ts');

/** Ejecuta la CLI real como en producción: con el rol platform_runtime. */
function cli(args: string[], env: Record<string, string | undefined> = {}) {
  const res = spawnSync(TSX, [SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 60_000,
    stdin: 'ignore',
    env: { PATH: process.env.PATH, DATABASE_URL: runtimeUrl(), ...env },
  } as any);
  return {
    code: res.status,
    out: res.stdout ?? '',
    err: res.stderr ?? '',
  };
}

describe('CLI team:create-owner (Postgres real)', () => {
  let db: PrismaClient;

  beforeAll(() => {
    db = ownerDb();
  });
  afterAll(() => db.$disconnect());
  beforeEach(() => resetData(db));

  it('rechaza --password por argumento: no existe esa opción y no se crea nada', async () => {
    const res = cli([
      '--email',
      'a@b.co',
      '--name',
      'Ana',
      '--password',
      'secreto-123456',
    ]);
    expect(res.code).not.toBe(0);
    expect(res.err).toMatch(/--password/);
    expect(res.out + res.err).not.toContain('OWNER creado');
    expect(await db.teamUser.count()).toBe(0);
  });

  it.each([
    ['sin email', ['--name', 'Ana']],
    ['sin nombre', ['--email', 'a@b.co']],
    ['email no válido', ['--email', 'no-email', '--name', 'Ana']],
    ['argumento suelto', ['--email', 'a@b.co', '--name', 'Ana', 'extra']],
  ])('argumentos incorrectos (%s): exit != 0', async (_n, args) => {
    expect(cli(args).code).not.toBe(0);
    expect(await db.teamUser.count()).toBe(0);
  });

  it('sin DATABASE_URL falla', () => {
    const res = cli(['--email', 'a@b.co', '--name', 'Ana'], {
      DATABASE_URL: '',
    });
    expect(res.code).not.toBe(0);
    expect(res.err).toMatch(/DATABASE_URL/);
  });

  describe('alta', () => {
    let app: INestApplication;
    beforeAll(async () => {
      clock.start();
      app = await createApp();
    });
    afterAll(async () => {
      await app.close();
      clock.stop();
    });

    it('crea el primer OWNER con contraseña temporal generada (una sola vez), forzando cambio y 2FA, y lo audita', async () => {
      const res = cli(['--email', 'Primero@Example.com', '--name', 'Primero']);
      expect(res.err).toBe('');
      expect(res.code).toBe(0);
      const password = /contraseña temporal: (\S+)/.exec(res.out)?.[1];
      expect(password).toHaveLength(24);

      const user = await db.teamUser.findUniqueOrThrow({
        where: { email: 'primero@example.com' },
      });
      expect(user).toMatchObject({
        role: 'OWNER',
        active: true,
        mustChangePassword: true,
        totpSecretEnc: null,
      });
      expect(user.passwordHash).not.toContain(password);

      const audit = await db.auditEvent.findMany({
        where: { action: 'team.owner_created_cli' },
      });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        entityType: 'TeamUser',
        entityId: user.id,
        actorId: null,
      });
      expect(JSON.stringify(audit[0])).not.toContain(password);
      expect(JSON.stringify(audit[0])).not.toContain(user.passwordHash);

      // Y la contraseña mostrada es la que vale en el login.
      const login = await call(app, 'post', '/auth/login', {
        body: { email: 'primero@example.com', password },
      }).expect(200);
      expect(login.body).toEqual({ next: 'setup', mustChangePassword: true });
    });

    it('si ya hay un OWNER activo falla (exit != 0) y no crea nada; --force-additional lo permite', async () => {
      expect(cli(['--email', 'uno@example.com', '--name', 'Uno']).code).toBe(0);
      const second = cli(['--email', 'dos@example.com', '--name', 'Dos']);
      expect(second.code).not.toBe(0);
      expect(second.err).toMatch(/--force-additional/);
      expect(await db.teamUser.count()).toBe(1);

      const forced = cli([
        '--email',
        'dos@example.com',
        '--name',
        'Dos',
        '--force-additional',
      ]);
      expect(forced.code).toBe(0);
      expect(await db.teamUser.count({ where: { role: 'OWNER' } })).toBe(2);
      expect(
        await db.auditEvent.count({
          where: { action: 'team.owner_created_cli' },
        }),
      ).toBe(2);
    });

    it('un OWNER desactivado no cuenta como OWNER existente', async () => {
      expect(cli(['--email', 'uno@example.com', '--name', 'Uno']).code).toBe(0);
      await db.teamUser.updateMany({ data: { active: false } });
      expect(cli(['--email', 'dos@example.com', '--name', 'Dos']).code).toBe(0);
    });

    it('no pisa un email ya existente aunque se fuerce', async () => {
      expect(cli(['--email', 'uno@example.com', '--name', 'Uno']).code).toBe(0);
      const dup = cli([
        '--email',
        'UNO@example.com',
        '--name',
        'Otro',
        '--force-additional',
      ]);
      expect(dup.code).not.toBe(0);
      expect(dup.err).toMatch(/ya existe/i);
      expect(await db.teamUser.count()).toBe(1);
    });
  });
});
