import { desiredStateHash } from '../signing/canonical';

export const CONTRACT_VERSION = 1;
/** Vigencia del estado deseado firmado (D-041). */
export const DESIRED_STATE_TTL_S = 30 * 24 * 60 * 60;

export interface DesiredInstance {
  id: string;
  type: 'SAAS' | 'DEDICATED';
  status: string;
}

export interface DesiredTenant {
  platformRef: string;
  name: string;
  status: string;
  ownerEmail: string | null;
  ownerActivated: boolean;
  activationCodeHash: string | null;
  activationCodeExpiresAt: Date | null;
}

/**
 * Parte estable del estado deseado (sin nonce/seq/iat/exp). Lista TODOS los talleres de la
 * instancia, incluidos DELETED y ADOPTED, para que la instancia bloquee las bajas.
 * `owner` solo mientras el taller está PENDING y su dueño no se activó nunca (D-036).
 * Sin `license` (T-0006b) ni `update`/`registryToken` reales (T-0010).
 */
export function buildStableState(input: {
  kid: string;
  instance: DesiredInstance;
  tenants: DesiredTenant[];
  rotateKeyPending: boolean;
}) {
  return {
    iss: 'platform',
    kid: input.kid,
    instanceId: input.instance.id,
    mode: input.instance.type === 'SAAS' ? 'saas' : 'dedicated',
    suspended: input.instance.status === 'SUSPENDED',
    tenants: input.tenants.map((tenant) => ({
      ref: tenant.platformRef,
      name: tenant.name,
      status: tenant.status,
      owner:
        tenant.status === 'PENDING' &&
        !tenant.ownerActivated &&
        tenant.ownerEmail &&
        tenant.activationCodeHash
          ? {
              email: tenant.ownerEmail,
              activationCodeHash: tenant.activationCodeHash,
              activationCodeExpiresAt:
                tenant.activationCodeExpiresAt?.toISOString() ?? null,
            }
          : null,
    })),
    update: null,
    registryToken: null,
    rotateKeyPending: input.rotateKeyPending,
  };
}

export function stateHash(stable: Record<string, unknown>): string {
  return desiredStateHash(stable);
}

/** Estado completo listo para firmar. */
export function withEnvelope(
  stable: ReturnType<typeof buildStableState>,
  envelope: { nonce: string; seq: number; now: Date },
) {
  const iat = Math.floor(envelope.now.getTime() / 1000);
  return {
    ...stable,
    nonce: envelope.nonce,
    seq: envelope.seq,
    iat,
    exp: iat + DESIRED_STATE_TTL_S,
  };
}
