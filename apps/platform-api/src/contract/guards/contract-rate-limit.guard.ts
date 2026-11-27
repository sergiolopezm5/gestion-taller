import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Response } from 'express';
import { RateLimiter } from '../../auth/lib/rate-limiter';
import { REGISTRATION_ENDPOINT, ContractRequest } from '../contract.decorators';

export const WINDOW_MS = 15 * 60_000;
export const REGISTER_IP_LIMIT = 10;
export const IP_LIMIT = 120;
export const INSTANCE_LIMIT = 30;

/** Respuesta 429 con `Retry-After`; el cuerpo lo uniformiza el filtro de la app de contrato. */
export function tooManyRequests(res: Response, retryAfter: number): never {
  res.setHeader('Retry-After', String(retryAfter));
  throw new HttpException('RATE_LIMITED', HttpStatus.TOO_MANY_REQUESTS);
}

/** Contadores en memoria compartidos por los dos guards: valen mientras haya una sola API. */
@Injectable()
export class ContractRateLimiter {
  private readonly limiter = new RateLimiter();

  hitInstance(instanceId: string): number {
    return this.limiter.hit(`inst:${instanceId}`, INSTANCE_LIMIT, WINDOW_MS);
  }

  hitIp(ip: string, register: boolean): number {
    return register
      ? this.limiter.hit(`reg:${ip}`, REGISTER_IP_LIMIT, WINDOW_MS)
      : this.limiter.hit(`ip:${ip}`, IP_LIMIT, WINDOW_MS);
  }
}

/**
 * Límite por IP (antes de autenticar: frena la fuerza bruta). El límite por instancia lo aplica
 * `InstanceAuthGuard` DESPUÉS de autenticar, para que nadie agote el cupo de otra instancia
 * mandando su id.
 */
@Injectable()
export class ContractRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: ContractRateLimiter,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<ContractRequest>();
    const isRegister = !!this.reflector.getAllAndOverride<boolean>(
      REGISTRATION_ENDPOINT,
      [context.getHandler(), context.getClass()],
    );
    const retryAfter = this.limiter.hitIp(req.ip ?? 'desconocida', isRegister);
    if (retryAfter > 0)
      tooManyRequests(http.getResponse<Response>(), retryAfter);
    return true;
  }
}
