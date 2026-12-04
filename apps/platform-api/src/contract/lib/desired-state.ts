import { toSignedFeatures } from '../../licensing/lib/features';
import { desiredStateHash } from '../signing/canonical';

export const CONTRACT_VERSION = 1;
/** Vigencia del estado deseado firmado (D-041). */
export const DESIRED_STATE_TTL_S = 30 * 24 * 60 * 60;

export interface DesiredInstance {
  id: string;
  type: 'SAAS' | 'DEDICATED';
  status: string;
}

/** Licencia tal como está en BD: el plan (código y features) y las sobrescrituras. */
export interface DesiredLicense {
  planCode: string;
  planFeatures: readonly string[];
  featureOverrides: unknown;
}

/** Forma firmada de la licencia (ADR 0004 §1): `plan` es el código y `features` lleva TODAS las claves. */
export function signedLicense(license: DesiredLicense | null | undefined) {
  if (!license) return null;
  return {
    plan: license.planCode,
    features: toSignedFeatures(license.planFeatures, license.featureOverrides),
  };
}

export interface DesiredTenant {
  platformRef: string;
  name: string;
  status: string;
  ownerEmail: string | null;
  ownerActivated: boolean;
  activationCodeHash: string | null;
  activationCodeExpiresAt: Date | null;
  /** Licencia del taller (SaaS). En una dedicada se ignora: manda la de la instancia. */
  license?: DesiredLicense | null;
}

/**
 * Parte estable del estado deseado (sin nonce/seq/iat/exp). Lista TODOS los talleres de la
 * instancia, incluidos DELETED y ADOPTED, para que la instancia bloquee las bajas.
 * `owner` solo mientras el taller está PENDING y su dueño no se activó nunca (D-036).
 * `license` (T-0006): en una dedicada va arriba y `tenants[].license` es `null`; en la SaaS va
 * `license: null` arriba y la de cada taller en `tenants[].license` (D-040). Sin licencia, `null`:
 * la instancia no cambia nada mientras no exista. Sin `update`/`registryToken` reales (T-0010).
 */
export function buildStableState(input: {
  kid: string;
  instance: DesiredInstance;
  tenants: DesiredTenant[];
  /** Licencia de la instancia dedicada (la SaaS no tiene). */
  instanceLicense: DesiredLicense | null;
  rotateKeyPending: boolean;
}) {
  const saas = input.instance.type === 'SAAS';
  return {
    iss: 'platform',
    kid: input.kid,
    instanceId: input.instance.id,
    mode: input.instance.type === 'SAAS' ? 'saas' : 'dedicated',
    suspended: input.instance.status === 'SUSPENDED',
    license: saas ? null : signedLicense(input.instanceLicense),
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
      license: saas ? signedLicense(tenant.license) : null,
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
