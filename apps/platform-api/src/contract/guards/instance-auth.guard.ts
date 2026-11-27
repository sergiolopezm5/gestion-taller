import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { ContractRequest, REGISTRATION_ENDPOINT } from '../contract.decorators';
import { hashPresentedKey, matchKey } from '../lib/instance-key';
import {
  ContractRateLimiter,
  tooManyRequests,
} from './contract-rate-limit.guard';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const UNAUTHORIZED_MESSAGE = 'Credenciales no válidas.';

/**
 * Guard GLOBAL de la app de contrato: deniega por defecto. Solo `@RegistrationEndpoint()` se
 * salta la autenticación de instancia. Mismo 401 para id desconocido, clave errónea,
 * instancia DELETED o sin clave.
 */
@Injectable()
export class InstanceAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly rateLimit: ContractRateLimiter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (
      this.reflector.getAllAndOverride<boolean>(REGISTRATION_ENDPOINT, targets)
    ) {
      return true;
    }
    const http = context.switchToHttp();
    const req = http.getRequest<ContractRequest>();

    const rawId = req.headers['x-instance-id'];
    const instanceId =
      typeof rawId === 'string' && UUID.test(rawId) ? rawId : null;
    const authorization = req.headers.authorization;
    const bearer =
      typeof authorization === 'string' && /^Bearer [^\s]+$/.test(authorization)
        ? authorization.slice(7)
        : undefined;
    const presentedHash = hashPresentedKey(bearer);

    const row = instanceId
      ? await this.prisma.instance.findUnique({
          where: { id: instanceId },
          select: {
            id: true,
            status: true,
            keyHash: true,
            previousKeyHash: true,
            previousKeyExpiresAt: true,
          },
        })
      : null;
    const match = matchKey(
      row && row.status !== 'DELETED' ? row : null,
      presentedHash,
      new Date(),
    );
    if (!match || !row) throw new UnauthorizedException(UNAUTHORIZED_MESSAGE);

    const retryAfter = this.rateLimit.hitInstance(row.id);
    if (retryAfter > 0)
      tooManyRequests(http.getResponse<Response>(), retryAfter);

    req.instanceAuth = {
      instanceId: row.id,
      presentedHash,
      usedPrevious: match === 'previous',
    };
    return true;
  }
}
