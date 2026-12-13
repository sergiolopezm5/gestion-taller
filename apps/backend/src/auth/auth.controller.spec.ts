import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ConflictException } from '@nestjs/common';
import { AuthSessionsService } from './auth-sessions.service';
import { SESSION_CONFIG } from './session-config';
import {
  SessionRateLimiter,
  SessionRequestGuard,
} from './session-request.guard';
import { jwtTestConfigProvider } from '../testing/jwt-test-config';

describe('AuthController (HTTP)', () => {
  let app: INestApplication;
  const authService = { register: jest.fn(), login: jest.fn() };
  const originalEnv = { ...process.env };

  const validBody = {
    email: 'dueno@taller.com',
    password: 'una-clave-larga',
    workshopName: 'Taller Norte',
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: AuthSessionsService, useValue: {} },
        {
          provide: SESSION_CONFIG,
          useValue: { cookieSecure: 'auto', cookiePath: '/auth' },
        },
        jwtTestConfigProvider('s'),
        SessionRateLimiter,
        SessionRequestGuard,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    await app.close();
  });

  describe('POST /auth/register con ALLOW_PUBLIC_SIGNUP apagado', () => {
    it.each([undefined, 'false', 'TRUE', '1', ''])(
      'responde 404 sin mensaje con flag=%p y no registra',
      async (flag) => {
        if (flag === undefined) delete process.env.ALLOW_PUBLIC_SIGNUP;
        else process.env.ALLOW_PUBLIC_SIGNUP = flag;

        const res = await request(app.getHttpServer())
          .post('/auth/register')
          .send(validBody);

        expect(res.status).toBe(404);
        expect(res.body.message).toBe('Not Found');
        expect(authService.register).not.toHaveBeenCalled();
      },
    );

    it('body inválido también responde 404 (el guard va antes que la validación)', async () => {
      delete process.env.ALLOW_PUBLIC_SIGNUP;
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email: 'no-es-email' });
      expect(res.status).toBe(404);
      expect(authService.register).not.toHaveBeenCalled();
    });
  });

  describe('POST /auth/register con ALLOW_PUBLIC_SIGNUP=true', () => {
    beforeEach(() => {
      process.env.ALLOW_PUBLIC_SIGNUP = 'true';
    });

    it.each([
      ['email inválido', { ...validBody, email: 'x' }],
      ['contraseña corta', { ...validBody, password: '1234567' }],
      ['sin nombre de taller', { ...validBody, workshopName: '' }],
      [
        'contraseña de 129 caracteres',
        { ...validBody, password: 'a'.repeat(129) },
      ],
      [
        'nombre de taller de 121 caracteres',
        { ...validBody, workshopName: 'a'.repeat(121) },
      ],
      ['body vacío', {}],
    ])('400 con %s', async (_name, body) => {
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send(body);
      expect(res.status).toBe(400);
      expect(authService.register).not.toHaveBeenCalled();
    });

    it('201 con body válido y devuelve id, email y displayName', async () => {
      authService.register.mockResolvedValue({
        id: 'u1',
        email: validBody.email,
        displayName: null,
      });
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ ...validBody, rol: 'SUPERADMIN', tenantId: 'otro' });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: 'u1',
        email: validBody.email,
        displayName: null,
      });
      expect(authService.register).toHaveBeenCalledWith(
        validBody.email,
        validBody.password,
        validBody.workshopName,
        undefined,
      );
    });

    it('409 si el email ya existe', async () => {
      authService.register.mockRejectedValue(
        new ConflictException('Ya existe un usuario con ese email.'),
      );
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send(validBody);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Ya existe un usuario con ese email.');
    });
  });

  describe('POST /auth/login', () => {
    it.each([
      ['sin cabecera', undefined],
      ['con otro valor', 'XMLHttpRequest'],
    ])('403 %s X-Requested-With (CSRF de login, SEC-50)', async (_n, value) => {
      authService.login.mockResolvedValue({
        access_token: 't',
        session: { refreshToken: 'r' },
      });
      const req = request(app.getHttpServer()).post('/auth/login');
      if (value) req.set('X-Requested-With', value);
      const res = await req
        .type('form')
        .send({ email: 'a@b.com', password: 'abc' });
      expect(res.status).toBe(403);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(authService.login).not.toHaveBeenCalled();
    });

    it.each([
      ['sin body', {}],
      ['email inválido', { email: 'x', password: 'abc' }],
      ['password no string', { email: 'a@b.com', password: 123 }],
      [
        'password de 129 caracteres',
        { email: 'a@b.com', password: 'a'.repeat(129) },
      ],
    ])('400 con %s', async (_name, body) => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Requested-With', 'gestion-taller')
        .send(body);
      expect(res.status).toBe(400);
      expect(authService.login).not.toHaveBeenCalled();
    });

    it('body válido delega en el servicio', async () => {
      authService.login.mockResolvedValue({
        access_token: 't',
        session: { refreshToken: 'r' },
      });
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Requested-With', 'gestion-taller')
        .send({ email: 'a@b.com', password: 'abc' });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ access_token: 't' });
    });

    it.each([{ rememberMe: 'si' }, { isApp: 1 }])(
      '400 con casillas que no son booleanos (%j)',
      async (extra) => {
        const res = await request(app.getHttpServer())
          .post('/auth/login')
          .set('X-Requested-With', 'gestion-taller')
          .send({ email: 'a@b.com', password: 'abc', ...extra });
        expect(res.status).toBe(400);
        expect(authService.login).not.toHaveBeenCalled();
      },
    );

    it('pasa rememberMe, isApp y user-agent al servicio e ignora campos desconocidos', async () => {
      authService.login.mockResolvedValue({
        access_token: 't',
        session: { refreshToken: 'r' },
      });
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Requested-With', 'gestion-taller')
        .set('User-Agent', 'UA/1')
        .send({
          email: 'a@b.com',
          password: 'abc',
          rememberMe: true,
          isApp: false,
          role: 'SUPERADMIN',
        });
      expect(res.status).toBe(201);
      expect(authService.login).toHaveBeenCalledWith(
        'a@b.com',
        'abc',
        { rememberMe: true, isApp: false, userAgent: 'UA/1' },
        expect.any(String), // IP del cliente (req.ip)
      );
    });
  });
});
