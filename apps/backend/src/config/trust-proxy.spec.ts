import { Controller, Get, INestApplication, Req } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { configureHttp } from './configure-http';
import { parseTrustProxy } from './trust-proxy';

describe('parseTrustProxy', () => {
  it('vacío o indefinido → 0', () => {
    expect(parseTrustProxy(undefined)).toBe(0);
    expect(parseTrustProxy('')).toBe(0);
  });

  it('entero ≥ 0', () => {
    expect(parseTrustProxy('0')).toBe(0);
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy(' 2 ')).toBe(2);
  });

  it('cualquier otra cosa lanza error', () => {
    for (const v of ['-1', 'true', '1.5', 'loopback', 'abc']) {
      expect(() => parseTrustProxy(v)).toThrow();
    }
  });
});

describe('trust proxy (HTTP)', () => {
  @Controller('proto')
  class ProtoController {
    @Get()
    proto(@Req() req: { protocol: string }) {
      return { protocol: req.protocol };
    }
  }

  async function buildApp(trustProxy: string): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProtoController],
    }).compile();
    const nest = moduleRef.createNestApplication<NestExpressApplication>();
    configureHttp(nest, { TRUST_PROXY: trustProxy });
    await nest.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    return nest;
  }

  it('con 1 salto respeta X-Forwarded-Proto', async () => {
    const app = await buildApp('1');
    const res = await request(app.getHttpServer())
      .get('/proto')
      .set('X-Forwarded-Proto', 'https');
    expect(res.body.protocol).toBe('https');
    await app.close();
  });

  it('con 0 saltos lo ignora', async () => {
    const app = await buildApp('0');
    const res = await request(app.getHttpServer())
      .get('/proto')
      .set('X-Forwarded-Proto', 'https');
    expect(res.body.protocol).toBe('http');
    await app.close();
  });
});
