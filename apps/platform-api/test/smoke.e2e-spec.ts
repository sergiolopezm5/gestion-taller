import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ENV } from '../src/config/env.module';
import {
  SIGNING_MATERIAL,
  SigningService,
} from '../src/contract/signing/signing.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { testSigningEnv } from './support/signing';

describe('smoke', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/platform';
    process.env.TEAM_TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString(
      'base64',
    );
    process.env.TEAM_SESSION_SECRET = 'x'.repeat(40);
    process.env.PLATFORM_PUBLIC_PORT = '3001';
    Object.assign(process.env, testSigningEnv());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: async () => undefined,
        $disconnect: async () => undefined,
      })
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health es público', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('deniega por defecto sin sesión', async () => {
    await request(app.getHttpServer()).get('/team').expect(401);
  });

  it('POST sin X-Platform-Request devuelve 403', async () => {
    await request(app.getHttpServer()).post('/auth/login').send({}).expect(403);
  });

  it('el panel no puede inyectar la clave privada de firma', () => {
    expect(() => app.get(SIGNING_MATERIAL, { strict: false })).toThrow();
    expect(() => app.get(SigningService, { strict: false })).toThrow();
    const env = app.get(ENV);
    expect(env).not.toHaveProperty('signing');
    expect(JSON.stringify(Object.keys(env))).not.toMatch(/privateKey|signing/i);
  });
});
