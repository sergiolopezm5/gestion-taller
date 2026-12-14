/** «3,6-3,9» -> 3.9 (límite superior); «2,2» -> 2.2. */
export function upperBound(value: string): number | undefined {
  const parts = value
    .split('-')
    .map((p) => Number(p.trim().replace(',', '.')))
    .filter((n) => Number.isFinite(n));
  return parts.length ? Math.max(...parts) : undefined;
}
