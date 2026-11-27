// Regenera desired-state.example.{payload.json,jws} y heartbeat.response.json con la clave TEST-ONLY.
//   node contracts/platform/v1/generate-example.mjs
// Solo node:crypto. NUNCA usar esta clave fuera de pruebas.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const key = createPrivateKey(readFileSync(join(dir, 'test-keys/TEST-ONLY.private.pem')));
const heartbeat = JSON.parse(readFileSync(join(dir, 'heartbeat.request.json'), 'utf8'));

const iat = 1764065700; // 2025-11-25T10:15:00Z, fijo para que el ejemplo sea reproducible
const payload = {
  iss: 'platform',
  kid: 'test-only-1',
  instanceId: '0b8f0f55-5d0d-4a7a-9c1e-3f2a6e1d9b10',
  mode: 'dedicated',
  suspended: false,
  tenants: [
    {
      ref: '7a90c6a4-8f3e-4c6e-9f43-2b1d0f6a1c11',
      name: 'Taller Norte',
      status: 'ACTIVE',
      owner: null,
    },
    {
      ref: '3c1d5b88-2f0a-4d57-8a6b-0e9f4c7d2a22',
      name: 'Taller Sur',
      status: 'PENDING',
      owner: {
        email: 'dueno@example.com',
        activationCodeHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        activationCodeExpiresAt: '2025-12-02T10:00:00.000Z',
      },
    },
    {
      ref: '9d2e7f10-6a3b-4c58-b1d4-5e8a0c3f7b33',
      name: 'Taller adoptado · 9d2e7f10',
      status: 'ADOPTED',
      owner: null,
    },
  ],
  update: null,
  registryToken: null,
  rotateKeyPending: false,
  nonce: heartbeat.nonce,
  seq: 42,
  iat,
  exp: iat + 30 * 24 * 3600,
};
const b64 = (v) => Buffer.from(v).toString('base64url');
const input = `${b64(JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid: payload.kid }))}.${b64(JSON.stringify(payload))}`;
const jws = `${input}.${b64(sign(null, Buffer.from(input, 'ascii'), key))}`;

writeFileSync(join(dir, 'desired-state.example.payload.json'), JSON.stringify(payload, null, 2) + '\n');
writeFileSync(join(dir, 'desired-state.example.jws'), jws + '\n');
writeFileSync(join(dir, 'heartbeat.response.json'), JSON.stringify({ contractVersion: 1, desiredState: jws }, null, 2) + '\n');
