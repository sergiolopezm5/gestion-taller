import { createHmac } from 'node:crypto';

/** Implementación independiente de RFC 4226/6238 (no importa la de producción: sirve de oráculo). */
function base32ToBuffer(text: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of text.replace(/=+$/, '').toUpperCase()) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function codeForStep(secretBase32: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', base32ToBuffer(secretBase32))
    .update(msg)
    .digest();
  const off = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[off] & 0x7f) << 24) |
    (mac[off + 1] << 16) |
    (mac[off + 2] << 8) |
    mac[off + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

/** Un código de 6 dígitos que seguro NO es válido en ±1 pasos. */
export function wrongCode(secretBase32: string, step: number) {
  const valid = new Set(
    [step - 1, step, step + 1].map((s) => codeForStep(secretBase32, s)),
  );
  for (let n = 0; n < 1_000_000; n += 7919) {
    const candidate = String(n).padStart(6, '0');
    if (!valid.has(candidate)) return candidate;
  }
  throw new Error('imposible');
}
