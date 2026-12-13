import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

/** SEC-01: el panel /admin (cross-tenant) ya no existe. */
describe('/admin eliminado (AppModule completo, Prisma mockeado)', () => {
  let app: INestApplication;
  let token: string;
  const originalSecret = process.env.JWT_SECRET;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret-admin-removed';
    const prismaMock = new Proxy(
      { $connect: jest.fn(), $disconnect: jest.fn() },
      {
        get: (target, prop) =>
          prop in target
            ? (target as any)[prop]
            : new Proxy({}, { get: () => jest.fn().mockResolvedValue(null) }),
      },
    );
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    token = moduleRef.get(JwtService).sign({
      sub: 'u1',
      tenantId: 'tenant-a',
      role: 'SUPERADMIN',
    });
  });

  afterAll(async () => {
    await app?.close();
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  it('el token de prueba es válido en una ruta protegida existente', async () => {
    const res = await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(404);
  });

  it.each([
    ['get', '/admin/tenants'],
    ['patch', '/admin/tenants/x/features'],
    ['post', '/admin/tenants'],
    ['get', '/admin'],
  ])('%s %s con SUPERADMIN válido responde 404', async (method, url) => {
    const res = await (request(app.getHttpServer()) as any)
      [method](url)
      .set('Authorization', `Bearer ${token}`)
      .send({ plateLookupAllowed: true });
    expect(res.status).toBe(404);
  });

  it('sin token tampoco existe (404, no 401)', async () => {
    const res = await request(app.getHttpServer()).get('/admin/tenants');
    expect(res.status).toBe(404);
  });
});
