import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';
import { AuthSessionsService } from './auth-sessions.service';
import { LoginThrottleService } from './login-throttle.service';
import { LoginIpLimiter } from './login-ip-limiter';
import { LoginThrottledException } from './login-throttled.exception';

describe('AuthService', () => {
  let service: AuthService;
  let usersService: { findByEmail: jest.Mock };
  let tenantsService: { createTenantWithOwner: jest.Mock };
  let jwtService: { sign: jest.Mock };
  let sessions: { issue: jest.Mock; rotate: jest.Mock };
  let throttle: {
    reserveAttempt: jest.Mock;
    reset: jest.Mock;
  };
  let ipLimiter: LoginIpLimiter;

  beforeEach(async () => {
    usersService = { findByEmail: jest.fn() };
    tenantsService = { createTenantWithOwner: jest.fn() };
    jwtService = { sign: jest.fn().mockReturnValue('signed') };
    sessions = { issue: jest.fn(), rotate: jest.fn() };
    throttle = {
      reserveAttempt: jest.fn().mockResolvedValue({
        allowed: true,
        failedCount: 1,
        retryAfterSeconds: 0,
      }),
      reset: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: TenantsService, useValue: tenantsService },
        { provide: JwtService, useValue: jwtService },
        { provide: AuthSessionsService, useValue: sessions },
        { provide: LoginThrottleService, useValue: throttle },
        LoginIpLimiter,
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    ipLimiter = module.get(LoginIpLimiter);
  });

  it('register delega en createTenantWithOwner con la contraseña hasheada', async () => {
    tenantsService.createTenantWithOwner.mockResolvedValue({
      tenant: { id: 'tenant-1' },
      user: {
        id: 'user-1',
        email: 'owner@taller.com',
        displayName: null,
        role: Role.SUPERADMIN,
      },
    });

    const result = await service.register(
      'owner@taller.com',
      'password123',
      'Taller Norte',
    );

    const input = tenantsService.createTenantWithOwner.mock.calls[0][0];
    expect(input).toEqual(
      expect.objectContaining({
        workshopName: 'Taller Norte',
        email: 'owner@taller.com',
      }),
    );
    expect(input.passwordHash).not.toBe('password123');
    expect(await bcrypt.compare('password123', input.passwordHash)).toBe(true);
    expect(result).toEqual({
      id: 'user-1',
      email: 'owner@taller.com',
      displayName: null,
    });
  });

  it('register propaga el 409 si el email ya existe', async () => {
    tenantsService.createTenantWithOwner.mockRejectedValue(
      new ConflictException('Ya existe un usuario con ese email.'),
    );

    await expect(
      service.register('owner@taller.com', 'password123', 'Taller Norte'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('login firma la versión de sesión del usuario (ver, T-0046)', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      tenantId: 'tenant-1',
      role: Role.ADMIN,
      tokenVersion: 4,
      password: await bcrypt.hash('secreta', 4),
    });

    sessions.issue.mockResolvedValue({ refreshToken: 'r' });

    await expect(
      service.login('a@a.com', 'secreta', { rememberMe: true, isApp: false }),
    ).resolves.toEqual({
      access_token: 'signed',
      session: { refreshToken: 'r' },
    });
    expect(sessions.issue).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'user-1', tokenVersion: 4 }),
      { rememberMe: true, isApp: false },
    );
    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 'user-1',
      tenantId: 'tenant-1',
      role: Role.ADMIN,
      ver: 4,
    });
  });

  it('login con credenciales malas no abre sesión', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      password: await bcrypt.hash('otra', 4),
    });
    await expect(service.login('a@a.com', 'secreta')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sessions.issue).not.toHaveBeenCalled();
  });

  describe('límite de intentos (T-0042)', () => {
    const wrongUser = async () =>
      usersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        password: await bcrypt.hash('otra', 4),
      });
    const rightUser = async () => {
      usersService.findByEmail.mockResolvedValue({
        id: 'u',
        tenantId: 't',
        role: Role.ADMIN,
        tokenVersion: 1,
        password: await bcrypt.hash('secreta', 4),
      });
      sessions.issue.mockResolvedValue({ refreshToken: 'r' });
    };
    const reserved = (failedCount: number, retryAfterSeconds: number) =>
      throttle.reserveAttempt.mockResolvedValue({
        allowed: true,
        failedCount,
        retryAfterSeconds,
      });

    it('el intento que fija el bloqueo y falla devuelve 429 con la espera y lo registra en el log', async () => {
      await wrongUser();
      reserved(10, 60);
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const error = await service
        .login('Juan@Dominio.es', 'secreta', {}, '1.2.3.4')
        .catch((e) => e);
      expect(error).toBeInstanceOf(LoginThrottledException);
      expect(error.retryAfterSeconds).toBe(60);
      const line = warn.mock.calls[0][0] as string;
      expect(line).toContain('j***@d***.es');
      expect(line).toContain('1.2.3.4');
      expect(line).toContain('10 fallos');
      expect(line).not.toContain('secreta');
      warn.mockRestore();
    });

    it('espera creciente: devuelve la que fija la reserva de la cuenta', async () => {
      await wrongUser();
      reserved(14, 900);
      await expect(service.login('a@a.com', 'x')).rejects.toMatchObject({
        retryAfterSeconds: 900,
      });
    });

    it('cuenta bloqueada: 429 sin mirar usuario ni contraseña', async () => {
      throttle.reserveAttempt.mockResolvedValue({
        allowed: false,
        failedCount: 12,
        retryAfterSeconds: 42,
      });
      await expect(service.login('a@a.com', 'secreta')).rejects.toMatchObject({
        retryAfterSeconds: 42,
      });
      expect(usersService.findByEmail).not.toHaveBeenCalled();
    });

    it('respuesta idéntica exista o no el email, y bcrypt.compare se llama siempre (SEC-14)', async () => {
      const compare = jest.spyOn(bcrypt, 'compare');
      await wrongUser();
      const existing = await service.login('a@a.com', 'x').catch((e) => e);
      usersService.findByEmail.mockResolvedValue(null);
      const missing = await service.login('no@a.com', 'x').catch((e) => e);
      expect(existing).toBeInstanceOf(UnauthorizedException);
      expect(missing).toBeInstanceOf(UnauthorizedException);
      expect(missing.getResponse()).toEqual(existing.getResponse());
      expect(compare).toHaveBeenCalledTimes(2);
      expect(compare.mock.calls[1][1]).toMatch(/^\$2[aby]\$10\$/);

      reserved(10, 60);
      const lockedMissing = await service
        .login('no@a.com', 'x')
        .catch((e) => e);
      await wrongUser();
      const lockedExisting = await service
        .login('a@a.com', 'x')
        .catch((e) => e);
      expect(lockedMissing.getResponse()).toEqual(lockedExisting.getResponse());
      compare.mockRestore();
    });

    it('un login correcto borra el contador de la cuenta y devuelve el intento a la IP', async () => {
      await rightUser();
      await service.login('a@a.com', 'secreta', {}, '1.2.3.4');
      expect(throttle.reset).toHaveBeenCalledWith('a@a.com');
      expect(throttle.reserveAttempt).toHaveBeenCalledTimes(1);
    });

    it('con el 10.º intento reservado y la contraseña buena, entra', async () => {
      await rightUser();
      reserved(10, 60);
      await expect(service.login('a@a.com', 'secreta')).resolves.toMatchObject({
        access_token: 'signed',
      });
    });

    it('por IP: tras 50 fallos la 51.ª petición espera sin comparar, aunque la contraseña sea buena', async () => {
      await wrongUser();
      for (let i = 0; i < 50; i++) {
        await expect(
          service.login(`e${i}@a.com`, 'x', {}, '5.6.7.8'),
        ).rejects.toBeInstanceOf(UnauthorizedException);
      }
      usersService.findByEmail.mockClear();
      const error = await service
        .login('e99@a.com', 'otra', {}, '5.6.7.8')
        .catch((e) => e);
      expect(error).toBeInstanceOf(LoginThrottledException);
      expect(error.retryAfterSeconds).toBeGreaterThan(0);
      expect(usersService.findByEmail).not.toHaveBeenCalled();
      expect(throttle.reserveAttempt).toHaveBeenCalledTimes(50);
      // otra IP no se ve afectada
      await expect(
        service.login('e99@a.com', 'x', {}, '9.9.9.9'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('el bloqueo por IP se avisa en el log una sola vez, con la IP y sin email', async () => {
      await wrongUser();
      ipLimiter.limit = 2;
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      for (let i = 0; i < 6; i++) {
        await service.login(`ip${i}@a.com`, 'x', {}, '8.8.4.4').catch(() => {});
      }
      const ipLines = warn.mock.calls
        .map((c) => c[0] as string)
        .filter((l) => l.includes('por IP'));
      expect(ipLines).toHaveLength(1);
      expect(ipLines[0]).toContain('8.8.4.4');
      expect(ipLines[0]).not.toContain('@');
      warn.mockRestore();
    });

    it('los logins correctos no suman al límite por IP', async () => {
      await rightUser();
      for (let i = 0; i < 60; i++) {
        await service.login('a@a.com', 'secreta', {}, '5.6.7.8');
      }
      await wrongUser();
      await expect(
        service.login('a@a.com', 'x', {}, '5.6.7.8'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(ipLimiter.reserve('5.6.7.8')).toBe(0);
    });

    it('la IP se reserva antes de cualquier await (ráfaga en paralelo)', async () => {
      await wrongUser();
      ipLimiter.limit = 5;
      const results = await Promise.allSettled(
        Array.from({ length: 20 }, (_, i) =>
          service.login(`p${i}@a.com`, 'x', {}, '7.7.7.7'),
        ),
      );
      const throttled = results.filter(
        (r) =>
          r.status === 'rejected' &&
          r.reason instanceof LoginThrottledException,
      );
      expect(throttled).toHaveLength(15);
      expect(usersService.findByEmail).toHaveBeenCalledTimes(5);
    });
  });

  it('refresh firma con los datos actuales del usuario que devuelve la rotación', async () => {
    sessions.rotate.mockResolvedValue({
      refreshToken: 'nuevo',
      expiresAt: new Date(),
      user: { id: 'u', tenantId: 't', role: Role.MECHANIC, tokenVersion: 2 },
    });
    const out = await service.refresh('viejo', { userAgent: 'ua' });
    expect(sessions.rotate).toHaveBeenCalledWith('viejo', { userAgent: 'ua' });
    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 'u',
      tenantId: 't',
      role: Role.MECHANIC,
      ver: 2,
    });
    expect(out).toEqual({
      access_token: 'signed',
      session: expect.objectContaining({ refreshToken: 'nuevo' }),
    });
  });
});
