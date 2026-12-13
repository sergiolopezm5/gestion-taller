import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtStrategy } from '../auth/jwt.strategy';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildCustomersVehiclesPrisma,
  TENANT_A,
  TENANT_B,
} from '../testing/fake-customers-vehicles-prisma';
import {
  jwtTestConfigProvider,
  withForeignEnvJwtSecret,
} from '../testing/jwt-test-config';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

const SECRET = 'test-secret-customers';

describe('CustomersController por HTTP (guards reales, Prisma simulado)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let db: ReturnType<typeof buildCustomersVehiclesPrisma>;
  let restoreEnv: () => void;

  beforeAll(() => {
    restoreEnv = withForeignEnvJwtSecret();
  });
  afterAll(() => restoreEnv());

  beforeEach(async () => {
    db = buildCustomersVehiclesPrisma();
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: SECRET })],
      controllers: [CustomersController],
      providers: [
        jwtTestConfigProvider(SECRET),
        JwtStrategy,
        CustomersService,
        { provide: PrismaService, useValue: db.prisma },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    jwt = moduleRef.get(JwtService);
  });

  afterEach(() => app.close());

  const as = (role: string, tenantId = TENANT_A) => ({
    Authorization: `Bearer ${db.sessions.sign(jwt, { sub: 'u', tenantId, role })}`,
  });
  const http = () => request(app.getHttpServer());

  it('el listado usa el tenantId del JWT, no el que llegue en la query', async () => {
    const res = await http()
      .get(`/customers?tenantId=${TENANT_B}`)
      .set(as('MECHANIC'))
      .expect(200);
    expect(res.body.map((c: { id: string }) => c.id)).toEqual(['c-a']);
    expect(db.customer.findMany.mock.calls[0][0].where.tenantId).toBe(TENANT_A);
  });

  it('leer un cliente de otro taller da 404', async () => {
    await http().get('/customers/c-b').set(as('ADMIN')).expect(404);
    await http().get('/customers/c-a').set(as('ADMIN')).expect(200);
  });

  it('ADMIN no puede modificar ni borrar un cliente de otro taller (404)', async () => {
    await http()
      .patch('/customers/c-b')
      .set(as('ADMIN'))
      .send({ name: 'hack' })
      .expect(404);
    await http().delete('/customers/c-b').set(as('ADMIN')).expect(404);
    for (const call of db.customer.updateMany.mock.calls)
      expect(call[0].where.tenantId).toBe(TENANT_A);
  });

  it('crear guarda el tenantId del JWT aunque el body traiga otro', async () => {
    await http()
      .post('/customers')
      .set(as('ADMIN'))
      .send({ name: 'Nuevo', tenantId: TENANT_B })
      .expect(201);
    expect(db.customer.create.mock.calls[0][0].data.tenantId).toBe(TENANT_A);
  });

  it('body inválido: 400 y no escribe', async () => {
    await http()
      .post('/customers')
      .set(as('ADMIN'))
      .send({ name: 123 })
      .expect(400);
    expect(db.customer.create).not.toHaveBeenCalled();
  });

  it.each(['MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION'])(
    '%s no puede crear, modificar ni borrar (403)',
    async (role) => {
      await http()
        .post('/customers')
        .set(as(role))
        .send({ name: 'x' })
        .expect(403);
      await http()
        .patch('/customers/c-a')
        .set(as(role))
        .send({ name: 'x' })
        .expect(403);
      await http().delete('/customers/c-a').set(as(role)).expect(403);
      for (const write of db.writes) expect(write).not.toHaveBeenCalled();
    },
  );

  it('RECEPTIONIST y ADMINISTRATION no leen clientes (403); SUPERADMIN sí', async () => {
    await http().get('/customers').set(as('RECEPTIONIST')).expect(403);
    await http().get('/customers').set(as('ADMINISTRATION')).expect(403);
    await http().get('/customers').set(as('SUPERADMIN')).expect(200);
  });

  it('sin token 401', async () => {
    await http().get('/customers').expect(401);
  });
});
