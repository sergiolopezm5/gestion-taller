import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { Request } from 'express';

export const REGISTRATION_ENDPOINT = 'contract:registrationEndpoint';

/**
 * Único modo de saltarse la autenticación de instancia en la app de contrato: el endpoint se
 * autentica con el token de registro del cuerpo. Todo lo demás se deniega por defecto.
 */
export const RegistrationEndpoint = () =>
  SetMetadata(REGISTRATION_ENDPOINT, true);

/** Instancia autenticada por el guard (la clave ya se comprobó una vez; se repite bajo bloqueo). */
export interface InstanceAuth {
  instanceId: string;
  /** SHA-256 de la clave presentada: se vuelve a comprobar dentro de la transacción. */
  presentedHash: string;
  usedPrevious: boolean;
}

export type ContractRequest = Request & { instanceAuth?: InstanceAuth };

export const CurrentInstance = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): InstanceAuth =>
    ctx.switchToHttp().getRequest<ContractRequest>().instanceAuth,
);
