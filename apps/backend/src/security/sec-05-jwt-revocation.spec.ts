import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import * as request from 'supertest';
import { JwtStrategy } from '../auth/jwt.strategy';
import { MeController } from '../me/me.controller';
import { PrismaService } from '../prisma/prisma.service';
import {
  jwtTestConfigProvider,
  withForeignEnvJwtSecret,
} from '../testing/jwt-test-config';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';

const SECRET = 'test-secret-sec-05';
const TENANT_A = 'tenant-a';

type Row = {
  id: string;
  tenantId: string;
  email: string;
  role: string;
  tokenVersion: number;
};

/** "BD" de usuarios con estado: el cambio de rol y el borrado se ven en la siguiente petición. */
function buildPrisma() {
  const users: Row[] = [
    {
      id: 'owner',
      tenantId: TENANT_A,
      email: 'owner@a.com',
      role: 'SUPERADMIN',
      tokenVersion: 0,
    },
    {
      id: 'boss',
      tenantId: TENANT_A,
      email: 'boss@a.com',
      role: 'SUPERADMIN',
      tokenVersion: 0,
    },
  ];
  const byWhere = (where: Partial<Row>) =>
    users.find((u) =>
      Object.entries(where).every(([k, v]) => (u as any)[k] === v),
    ) ?? null;
  const zero = { count: jest.fn().mockResolvedValue(0) };

  const prisma: any = {
    users,
    user: {
      findUnique: jest.fn(async ({ where }: { where: Partial<Row> }) =>
        byWhere(where),
      ),
      findFirst: jest.fn(async ({ where }: { where: Partial<Row> }) =>
        byWhere(where),
      ),
      findMany: jest.fn(async ({ where }: { where: Partial<Row> }) =>
        users.filter((u) => u.tenantId === where.tenantId),
      ),
      count: jest.fn(
        async ({ where }: { where: Partial<Row> }) =>
          users.filter((u) =>
            Object.entries(where).every(([k, v]) => (u as any)[k] === v),
          ).length,
      ),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: any }) => {
          const u = users.find((r) => r.id === where.id)!;
          if (data.role !== undefined) u.role = data.role;
          if (data.tokenVersion?.increment) {
            u.tokenVersion += data.tokenVersion.increment;
          }
          return { ...u };
        },
      ),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const i = users.findIndex((r) => r.id === where.id);
        return users.splice(i, 1)[0];
      }),
    },
    userWorkOrderCardPrefs: { deleteMany: jest.fn() },
    appointment: zero,
    timeEntry: zero,
    workOrderServiceLabor: zero,
    workOrderInspection: zero,
  };
  prisma.$transaction = jest.fn((fn: (tx: unknown) => unknown) => fn(prisma));
  return prisma;
}

describe('SEC-05: el JWT se revalida y se revoca (T-0046)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let prisma: ReturnType<typeof buildPrisma>;
  let restoreEnv: () => void;
  beforeAll(() => {
    restoreEnv = withForeignEnvJwtSecret();
  });
  afterAll(() => restoreEnv());

  beforeEach(async () => {
    prisma = buildPrisma();
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: SECRET })],
      controllers: [UsersController, MeController],
      providers: [
        jwtTestConfigProvider(SECRET),
        JwtStrategy,
        UsersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    jwt = moduleRef.get(JwtService);
  });

  afterEach(() => app.close());

  /** Token como el que emite AuthService.login con la versión actual del usuario. */
  const tokenOf = (id: string) => {
    const u = prisma.users.find((r: Row) => r.id === id)!;
    return `Bearer ${jwt.sign({ sub: u.id, tenantId: u.tenantId, role: u.role, ver: u.tokenVersion })}`;
  };
  const http = () => request(app.getHttpServer());

  it('reproduce SEC-05: con el rol bajado en la BD, el token de SUPERADMIN ya no abre /users', async () => {
    const token = tokenOf('owner');
    await http().get('/users').set('Authorization', token).expect(200);

    // Cambio directo en la BD, sin subir la versión: el rol del token no cuenta.
    prisma.users.find((r: Row) => r.id === 'owner')!.role = 'MECHANIC';

    await http().get('/users').set('Authorization', token).expect(403);
    const me = await http().get('/me').set('Authorization', token).expect(200);
    expect(me.body.user.role).toBe('MECHANIC');
  });

  it('cambiar el rol por PATCH /users/:id cierra las sesiones de ese usuario (401)', async () => {
    const victim = tokenOf('owner');
    const boss = tokenOf('boss');

    await http()
      .patch('/users/owner')
      .set('Authorization', boss)
      .send({ role: 'ADMIN' })
      .expect(200);

    await http().get('/me').set('Authorization', victim).expect(401);
    // Quien hizo el cambio sigue dentro.
    await http().get('/users').set('Authorization', boss).expect(200);
    // Al volver a entrar, el token nuevo lleva el rol nuevo.
    const fresh = await http()
      .get('/me')
      .set('Authorization', tokenOf('owner'))
      .expect(200);
    expect(fresh.body.user.role).toBe('ADMIN');
  });

  it('editar otros datos (nombre) no cierra la sesión', async () => {
    const victim = tokenOf('owner');
    await http()
      .patch('/users/owner')
      .set('Authorization', tokenOf('boss'))
      .send({ displayName: 'Dueño' })
      .expect(200);
    await http().get('/me').set('Authorization', victim).expect(200);
  });

  it('usuario borrado: 401 en la siguiente petición', async () => {
    const victim = tokenOf('owner');
    await http()
      .delete('/users/owner')
      .set('Authorization', tokenOf('boss'))
      .expect(200);
    await http().get('/me').set('Authorization', victim).expect(401);
    await http().get('/users').set('Authorization', victim).expect(401);
  });

  it('token con la versión vieja: 401', async () => {
    const old = tokenOf('owner');
    prisma.users.find((r: Row) => r.id === 'owner')!.tokenVersion = 1;
    await http().get('/me').set('Authorization', old).expect(401);
  });

  it('tenant del token distinto al de la BD: 401', async () => {
    const forged = jwt.sign({
      sub: 'owner',
      tenantId: 'tenant-b',
      role: 'SUPERADMIN',
      ver: 0,
    });
    await http()
      .get('/me')
      .set('Authorization', `Bearer ${forged}`)
      .expect(401);
  });

  it('al borrar el usuario se borran sus suscripciones push (onDelete: Cascade)', () => {
    const push = Prisma.dmmf.datamodel.models.find(
      (m) => m.name === 'PushSubscription',
    )!;
    const relation = push.fields.find((f) => f.name === 'user')!;
    expect(relation.relationOnDelete).toBe('Cascade');
  });
});
