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
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

const SECRET = 'test-secret-vehicles';

describe('VehiclesController por HTTP (guards reales, Prisma simulado)', () => {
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
      controllers: [VehiclesController],
      providers: [
        jwtTestConfigProvider(SECRET),
        JwtStrategy,
        VehiclesService,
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

  it('el listado usa el tenantId del JWT aunque se filtre por un cliente de otro taller', async () => {
    const res = await http()
      .get('/vehicles?customerId=c-b')
      .set(as('MECHANIC'))
      .expect(200);
    expect(db.vehicle.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: TENANT_A,
      customerId: 'c-b',
    });
    expect(res.body.map((v: { id: string }) => v.id)).not.toContain('v-b');
  });

  it('leer un vehículo de otro taller da 404; el propio, 200', async () => {
    await http().get('/vehicles/v-b').set(as('MECHANIC')).expect(404);
    await http().get('/vehicles/v-a').set(as('MECHANIC')).expect(200);
  });

  it('ADMIN no puede modificar ni borrar un vehículo de otro taller (404)', async () => {
    await http()
      .patch('/vehicles/v-b')
      .set(as('ADMIN'))
      .send({ plate: 'HACK1' })
      .expect(404);
    await http().delete('/vehicles/v-b').set(as('ADMIN')).expect(404);
    expect(db.vehicle.updateMany.mock.calls[0][0].where.tenantId).toBe(
      TENANT_A,
    );
    expect(db.vehicle.deleteMany.mock.calls[0][0].where.tenantId).toBe(
      TENANT_A,
    );
  });

  it('crear con un cliente de otro taller da 404 y no crea', async () => {
    await http()
      .post('/vehicles')
      .set(as('ADMIN'))
      .send({ customerId: 'c-b', plate: '9999ZZZ' })
      .expect(404);
    expect(db.vehicle.create).not.toHaveBeenCalled();
  });

  it('crear guarda el tenantId del JWT aunque el body traiga otro', async () => {
    await http()
      .post('/vehicles')
      .set(as('ADMIN'))
      .send({ customerId: 'c-a', plate: '9999zzz', tenantId: TENANT_B })
      .expect(201);
    expect(db.vehicle.create.mock.calls[0][0].data).toMatchObject({
      tenantId: TENANT_A,
      plate: '9999ZZZ',
    });
  });

  it('body inválido (matrícula corta): 400 y no escribe', async () => {
    await http()
      .post('/vehicles')
      .set(as('ADMIN'))
      .send({ customerId: 'c-a', plate: 'AB' })
      .expect(400);
    expect(db.customer.findFirst).not.toHaveBeenCalled();
    expect(db.vehicle.create).not.toHaveBeenCalled();
  });

  it.each(['MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION'])(
    '%s no puede crear, modificar ni borrar (403)',
    async (role) => {
      await http()
        .post('/vehicles')
        .set(as(role))
        .send({ customerId: 'c-a', plate: '9999ZZZ' })
        .expect(403);
      await http()
        .patch('/vehicles/v-a')
        .set(as(role))
        .send({ plate: '9999ZZZ' })
        .expect(403);
      await http().delete('/vehicles/v-a').set(as(role)).expect(403);
      for (const write of db.writes) expect(write).not.toHaveBeenCalled();
    },
  );

  it('sin token 401', async () => {
    await http().get('/vehicles').expect(401);
  });
});
