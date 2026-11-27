import { Inject, Injectable } from '@nestjs/common';
import { SigningMaterial } from './keyring';

/** Material de firma: solo lo provee `ContractModule` (la app del panel no puede inyectarlo). */
export const SIGNING_MATERIAL = Symbol('SIGNING_MATERIAL');
import { signJws } from './jws';

/** Firma con la clave de la plataforma. La clave privada no sale de este servicio. */
@Injectable()
export class SigningService {
  constructor(
    @Inject(SIGNING_MATERIAL) private readonly material: SigningMaterial,
  ) {}

  get kid(): string {
    return this.material.kid;
  }

  sign(payload: Record<string, unknown>): string {
    return signJws(payload, {
      kid: this.material.kid,
      privateKey: this.material.privateKey,
    });
  }
}
