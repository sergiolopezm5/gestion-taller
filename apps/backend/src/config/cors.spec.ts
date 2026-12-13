import { Controller, Get, INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { configureHttp } from './configure-http';
import {
  createCorsPolicy,
  isPrivateNetworkOrigin,
  parseAllowedOrigins,
  parseBooleanFlag,
} from './cors';

describe('cors (unitarios)', () => {
  const policy = (raw: string, allowPrivateNetworks: boolean) =>
    createCorsPolicy({
      allowedOrigins: parseAllowedOrigins(raw),
      allowPrivateNetworks,
    });

  it('permite un origen https configurado', () => {
    expect(
      policy('https://taller.example.com', false).isAllowed(
        'https://taller.example.com',
      ),
    ).toBe(true);
  });

  it('rechaza el origen http no listado', () => {
    expect(
      policy('https://taller.example.com', false).isAllowed(
        'http://taller.example.com',
      ),
    ).toBe(false);
  });

  it('rechaza IP privada y localhost con el flag a false, y los acepta con true', () => {
    const strict = policy('', false);
    const open = policy('', true);
    for (const o of [
      'http://localhost:5173',
      'http://192.168.1.10',
      'http://10.0.0.5',
      'http://172.20.0.1',
      'http://[::1]:3000',
    ]) {
      expect(strict.isAllowed(o)).toBe(false);
      expect(open.isAllowed(o)).toBe(true);
    }
    expect(open.isAllowed('http://172.32.0.1')).toBe(false);
    expect(open.isAllowed('http://8.8.8.8')).toBe(false);
  });

  it('flag ausente equivale a true', () => {
    expect(parseBooleanFlag(undefined, true)).toBe(true);
    expect(parseBooleanFlag('', true)).toBe(true);
    expect(parseBooleanFlag('0', true)).toBe(false);
    expect(parseBooleanFlag('TRUE', false)).toBe(true);
    expect(() => parseBooleanFlag('quizas', true)).toThrow();
  });

  it('sin Origin pasa', () => {
    expect(policy('', false).isAllowed(undefined)).toBe(true);
  });

  it('normaliza barra final y mayúsculas', () => {
    const p = policy('https://Taller.Example.com/', false);
    expect(p.isAllowed('https://taller.example.com')).toBe(true);
  });

  it('rechaza el origen literal null', () => {
    expect(policy('', true).isAllowed('null')).toBe(false);
  });

  it('descarta entradas inválidas', () => {
    expect(
      parseAllowedOrigins('no-es-url, ftp://x.com, https://ok.com'),
    ).toEqual(['https://ok.com']);
  });

  it('isPrivateNetworkOrigin ignora esquemas no http(s)', () => {
    expect(isPrivateNetworkOrigin('ftp://localhost')).toBe(false);
  });
});

describe('cors (HTTP)', () => {
  let app: INestApplication;
  const handler = jest.fn(() => ({ ok: true }));

  @Controller('ping')
  class PingController {
    @Get()
    ping() {
      return handler();
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PingController],
    }).compile();
    const nest = moduleRef.createNestApplication<NestExpressApplication>();
    configureHttp(nest, {
      CORS_ALLOWED_ORIGINS: 'https://taller.example.com',
      CORS_ALLOW_PRIVATE_NETWORKS: 'false',
    });
    await nest.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    app = nest;
  });

  afterAll(() => app.close());
  beforeEach(() => handler.mockClear());

  it('origen no permitido → 403 sin traza y sin ejecutar el handler', async () => {
    const res = await request(app.getHttpServer())
      .get('/ping')
      .set('Origin', 'https://evil.com');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      statusCode: 403,
      message: 'Origin not allowed',
    });
    expect(res.text).not.toContain('at ');
    expect(handler).not.toHaveBeenCalled();
  });

  it('origen permitido → Access-Control-Allow-Origin', async () => {
    const res = await request(app.getHttpServer())
      .get('/ping')
      .set('Origin', 'https://taller.example.com');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(
      'https://taller.example.com',
    );
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('preflight OPTIONS → 204', async () => {
    const res = await request(app.getHttpServer())
      .options('/ping')
      .set('Origin', 'https://taller.example.com')
      .set('Access-Control-Request-Method', 'GET');
    expect(res.status).toBe(204);
    expect(handler).not.toHaveBeenCalled();
  });

  it('sin X-Powered-By', async () => {
    const res = await request(app.getHttpServer()).get('/ping');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('cors (credenciales)', () => {
  let app: INestApplication;

  @Controller('ping')
  class PingController {
    @Get()
    ping() {
      return { ok: true };
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PingController],
    }).compile();
    const nest = moduleRef.createNestApplication<NestExpressApplication>();
    configureHttp(nest, {
      CORS_ALLOWED_ORIGINS: 'https://taller.example.com',
      CORS_ALLOW_PRIVATE_NETWORKS: 'true',
    });
    await nest.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    app = nest;
  });

  afterAll(() => app.close());

  it('origen de la lista explícita → Allow-Credentials', async () => {
    const res = await request(app.getHttpServer())
      .get('/ping')
      .set('Origin', 'https://taller.example.com');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('red privada permitida pero fuera de la lista → sin credenciales', async () => {
    const res = await request(app.getHttpServer())
      .get('/ping')
      .set('Origin', 'http://192.168.1.20');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(
      'http://192.168.1.20',
    );
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('el preflight admite X-Requested-With', async () => {
    const res = await request(app.getHttpServer())
      .options('/ping')
      .set('Origin', 'https://taller.example.com')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'x-requested-with');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-headers']).toMatch(
      /X-Requested-With/i,
    );
  });
});
