/** Nº de saltos de proxy de confianza (TRUST_PROXY). Vacío → 0. Otro valor que no sea entero ≥ 0 → error. */
export function parseTrustProxy(value?: string): number {
  const v = value?.trim();
  if (!v) return 0;
  if (!/^\d+$/.test(v)) {
    throw new Error(
      `TRUST_PROXY no válido: "${value}" (debe ser un entero mayor o igual que 0)`,
    );
  }
  return Number(v);
}
