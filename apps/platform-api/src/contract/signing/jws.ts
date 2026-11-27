import { KeyObject, sign } from 'node:crypto';

/** JWS compacto con EdDSA puro. El `alg` es fijo: nunca sale de la entrada. */
export const JWS_ALG = 'EdDSA';
export const JWS_TYP = 'JWT';

const b64url = (value: Buffer | string) =>
  Buffer.from(value).toString('base64url');

export function signJws(
  payload: Record<string, unknown>,
  signer: { kid: string; privateKey: KeyObject },
): string {
  const header = { alg: JWS_ALG, typ: JWS_TYP, kid: signer.kid };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signature = sign(
    null,
    Buffer.from(signingInput, 'ascii'),
    signer.privateKey,
  );
  return `${signingInput}.${b64url(signature)}`;
}
