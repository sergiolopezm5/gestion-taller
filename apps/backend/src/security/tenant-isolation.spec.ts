import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtStrategy } from '../auth/jwt.strategy';
import { MaintenanceController } from '../maintenance/maintenance.controller';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { ProcurementForceDeleteService } from '../maintenance/procurement-force-delete.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  jwtTestConfigProvider,
  withForeignEnvJwtSecret,
} from '../testing/jwt-test-config';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';
import { createSessionUsers } from '../testing/session-users';

const SECRET = 'test-secret-isolation';
const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';

type Where = { id?: string; tenantId?: string; [k: string]: unknown };

/**
 * Mock de Prisma que se comporta como una BD con dos talleres: solo devuelve
 * un registro si el `where` incluye el tenantId correcto (y el id).
 */
function buildPrisma() {
  const sessions = createSessionUsers();
  const users = [
    { id: 'user-a', tenantId: TENANT_A, email: 'a@a.com', role: 'SUPERADMIN' },
    { id: 'user-b', tenantId: TENANT_B, email: 'b@b.com', role: 'ADMIN' },
  ];
  const workOrders = [
    { id: 'wo-a', tenantId: TENANT_A, internalNumber: 'OT-1' },
    { id: 'wo-b', tenantId: TENANT_B, internalNumber: 'OT-2' },
  ];
  const find = (rows: any[]) =>
    jest.fn(
      async ({ where }: { where: Where }) =>
        rows.find(
          (r) =>
            (where.id === undefined || r.id === where.id) &&
            where.tenantId !== undefined &&
            r.tenantId === where.tenantId,
        ) ?? null,
    );
  const count = jest.fn().mockResolvedValue(0);

  const writes = {
    userUpdate: jest.fn(),
    userDelete: jest.fn(),
    userCreate: jest.fn(),
    prefsDeleteMany: jest.fn(),
    workOrderDelete: jest.fn(),
    workOrderDeleteMany: jest.fn(),
    workOrderUpdate: jest.fn(),
  };

  const prisma: any = {
    user: {
      findFirst: find(users),
      findUnique: sessions.findUnique,
      findMany: jest.fn(async ({ where }: { where: Where }) =>
        users.filter((u) => u.tenantId === where.tenantId),
      ),
      count,
      update: writes.userUpdate,
      delete: writes.userDelete,
      create: writes.userCreate,
    },
    userWorkOrderCardPrefs: { deleteMany: writes.prefsDeleteMany },
    workOrder: {
      findFirst: find(workOrders),
      count,
      delete: writes.workOrderDelete,
      deleteMany: writes.workOrderDeleteMany,
      update: writes.workOrderUpdate,
    },
    workOrderPart: { count },
    timeEntry: { count },
    appointment: { count },
    purchaseRequest: { count, findMany: jest.fn().mockResolvedValue([]) },
    purchaseOrder: { count, findMany: jest.fn().mockResolvedValue([]) },
    goodsReceipt: { count, findMany: jest.fn().mockResolvedValue([]) },
    supplierInvoice: { count, findMany: jest.fn().mockResolvedValue([]) },
    supplierReturn: { count, findMany: jest.fn().mockResolvedValue([]) },
    supplierRectificationInvoice: {
      count,
      findMany: jest.fn().mockResolvedValue([]),
    },
    customer: { count },
    vehicle: { count },
    workOrderServiceLabor: { count },
    workOrderInspection: { count },
  };
  prisma.$transaction = jest.fn((fn: (tx: unknown) => unknown) => fn(prisma));
  return { prisma, writes, sessions };
}

describe('Aislamiento entre talleres (guards reales, Prisma mockeado)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let prisma: ReturnType<typeof buildPrisma>['prisma'];
  let writes: ReturnType<typeof buildPrisma>['writes'];
  let sessions: ReturnType<typeof buildPrisma>['sessions'];
  const procurement = { forceDelete: jest.fn() };
  // T-0041: con el JWT_SECRET del entorno (p. ej. el .env que carga Prisma)
  // distinto del del test, todo daba 401. El test no debe depender del entorno.
  let restoreEnv: () => void;
  beforeAll(() => {
    restoreEnv = withForeignEnvJwtSecret();
  });
  afterAll(() => restoreEnv());

  beforeEach(async () => {
    ({ prisma, writes, sessions } = buildPrisma());
    procurement.forceDelete.mockReset();
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({
          secret: SECRET,
          signOptions: { expiresIn: '1h' },
        }),
      ],
      controllers: [UsersController, MaintenanceController],
      providers: [
        jwtTestConfigProvider(SECRET),
        JwtStrategy,
        UsersService,
        MaintenanceService,
        { provide: ProcurementForceDeleteService, useValue: procurement },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    jwt = moduleRef.get(JwtService);
  });

  afterEach(async () => {
    await app.close();
  });

  const tokenFor = (role: string, tenantId = TENANT_A, sub = 'user-a') =>
    sessions.sign(jwt, { sub, tenantId, role });
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  function expectNoWrites() {
    for (const [name, fn] of Object.entries(writes)) {
      expect({ name, calls: fn.mock.calls.length }).toEqual({ name, calls: 0 });
    }
    expect(procurement.forceDelete).not.toHaveBeenCalled();
  }

  describe('SUPERADMIN del taller A contra recursos del taller B', () => {
    it('PATCH /users/:idDeB responde 404 y no escribe', async () => {
      const res = await request(app.getHttpServer())
        .patch('/users/user-b')
        .set(auth(tokenFor('SUPERADMIN')))
        .send({ displayName: 'hack' });
      expect(res.status).toBe(404);
      expectNoWrites();
    });

    it('DELETE /users/:idDeB responde 404 y no escribe', async () => {
      const res = await request(app.getHttpServer())
        .delete('/users/user-b')
        .set(auth(tokenFor('SUPERADMIN')))
        .send();
      expect(res.status).toBe(404);
      expectNoWrites();
    });

    it('GET /maintenance/work-orders/:idDeB/impact responde 404', async () => {
      const res = await request(app.getHttpServer())
        .get('/maintenance/work-orders/wo-b/impact')
        .set(auth(tokenFor('SUPERADMIN')));
      expect(res.status).toBe(404);
      expectNoWrites();
    });

    it('POST /maintenance/work-orders/:idDeB/force-delete responde 404 y no escribe', async () => {
      const res = await request(app.getHttpServer())
        .post('/maintenance/work-orders/wo-b/force-delete')
        .set(auth(tokenFor('SUPERADMIN')))
        .send({ deleteDocuments: true });
      expect(res.status).toBe(404);
      expectNoWrites();
    });

    it('POST /maintenance/documents/:type/:idDeB/force-delete pasa el tenantId de A al servicio', async () => {
      procurement.forceDelete.mockResolvedValue(undefined);
      await request(app.getHttpServer())
        .post('/maintenance/documents/purchase-orders/doc-b/force-delete')
        .set(auth(tokenFor('SUPERADMIN')))
        .send();
      expect(procurement.forceDelete).toHaveBeenCalledWith(
        expect.anything(),
        TENANT_A,
        'purchase-orders',
        'doc-b',
      );
    });
  });

  describe('control positivo: recursos del propio taller', () => {
    it('GET /maintenance/work-orders/:idDeA/impact responde 200', async () => {
      const res = await request(app.getHttpServer())
        .get('/maintenance/work-orders/wo-a/impact')
        .set(auth(tokenFor('SUPERADMIN')));
      expect(res.status).toBe(200);
      expect(res.body.id).toBe('wo-a');
    });
  });

  describe('listados filtran por el tenantId del JWT', () => {
    it('GET /users consulta con tenantId = A y no devuelve usuarios de B', async () => {
      const res = await request(app.getHttpServer())
        .get('/users')
        .set(auth(tokenFor('SUPERADMIN')));
      expect(res.status).toBe(200);
      expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.user.findMany.mock.calls[0][0].where.tenantId).toBe(
        TENANT_A,
      );
      expect(res.body.map((u: { id: string }) => u.id)).toEqual(['user-a']);
    });

    it('GET /maintenance/summary cuenta siempre con tenantId = A', async () => {
      const res = await request(app.getHttpServer())
        .get('/maintenance/summary')
        .set(auth(tokenFor('SUPERADMIN')));
      expect(res.status).toBe(200);
      const wheres = [
        prisma.appointment.count,
        prisma.workOrder.count,
        prisma.customer.count,
        prisma.vehicle.count,
        prisma.purchaseOrder.count,
      ].flatMap((fn) => fn.mock.calls.map((c: any[]) => c[0].where));
      expect(wheres.length).toBeGreaterThan(0);
      for (const where of wheres) expect(where.tenantId).toBe(TENANT_A);
    });

    it('un SUPERADMIN del taller B ve su propio taller, no el de A', async () => {
      await request(app.getHttpServer())
        .get('/users')
        .set(auth(tokenFor('SUPERADMIN', TENANT_B, 'user-b')));
      expect(prisma.user.findMany.mock.calls[0][0].where.tenantId).toBe(
        TENANT_B,
      );
    });
  });

  describe('autorización', () => {
    it.each(['MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION', 'ADMIN'])(
      '%s de A recibe 403 en /users y /maintenance/summary',
      async (role) => {
        const server = app.getHttpServer();
        const h = auth(tokenFor(role));
        expect((await request(server).get('/users').set(h)).status).toBe(403);
        expect(
          (await request(server).get('/maintenance/summary').set(h)).status,
        ).toBe(403);
        expect(prisma.user.findMany).not.toHaveBeenCalled();
        expect(prisma.workOrder.count).not.toHaveBeenCalled();
      },
    );

    it('MECHANIC de A recibe 403 en las escrituras sensibles', async () => {
      const server = app.getHttpServer();
      const h = auth(tokenFor('MECHANIC'));
      expect(
        (await request(server).delete('/users/user-a').set(h)).status,
      ).toBe(403);
      expect(
        (
          await request(server)
            .post('/maintenance/work-orders/wo-a/force-delete')
            .set(h)
            .send({ deleteDocuments: false })
        ).status,
      ).toBe(403);
      expectNoWrites();
    });

    it('sin token 401; token firmado con otro secreto 401', async () => {
      const server = app.getHttpServer();
      expect((await request(server).get('/users')).status).toBe(401);
      const forged = new JwtService({ secret: 'otro' }).sign({
        sub: 'x',
        tenantId: TENANT_B,
        role: 'SUPERADMIN',
      });
      expect(
        (await request(server).get('/users').set(auth(forged))).status,
      ).toBe(401);
    });

    it('token sin tenantId es rechazado (401)', async () => {
      const t = jwt.sign({ sub: 'x', role: 'SUPERADMIN' });
      const res = await request(app.getHttpServer()).get('/users').set(auth(t));
      expect(res.status).toBe(401);
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });
  });
});
