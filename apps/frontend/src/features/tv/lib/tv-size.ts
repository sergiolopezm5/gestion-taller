/**
 * Tramos de tamaño de la TV. La letra se elige para leerse a 3-4 m: en la
 * pulgada más pequeña de cada tramo, el texto de los trabajos mide lo mismo que
 * en una TV de 32" con 3×2 tarjetas (≈1,1 cm), y crece con la TV, porque las
 * pantallas grandes suelen verse desde más lejos. Una TV más grande no lleva
 * letra más pequeña: lleva más tarjetas.
 *
 * `density` divide la escala de la TV (1rem = 1/100 del ancho de una 16:9):
 * con 1,35, por ejemplo, todo mide 1/1,35 y caben 4×3 tarjetas de igual forma.
 */
export type TvSizeTier = {
  id: 'S' | 'M' | 'L' | 'XL'
  /** Pulgadas incluidas (desde, hasta). */
  from: number
  to: number | null
  columns: number
  rows: number
  density: number
}

export const TV_SIZE_TIERS: TvSizeTier[] = [
  { id: 'S', from: 32, to: 42, columns: 3, rows: 2, density: 1 },
  { id: 'M', from: 43, to: 54, columns: 4, rows: 3, density: 1.35 },
  { id: 'L', from: 55, to: 64, columns: 5, rows: 3, density: 1.62 },
  { id: 'XL', from: 65, to: null, columns: 5, rows: 4, density: 1.74 },
]

/** Tramo de una TV; sin tamaño indicado (o menos de 32"), el de 32". */
export function tierForInches(inches: number | null | undefined): TvSizeTier {
  if (!inches) return TV_SIZE_TIERS[0]
  return TV_SIZE_TIERS.find((tier) => tier.to == null || inches <= tier.to) ?? TV_SIZE_TIERS[0]
}

export function tierLabel(tier: TvSizeTier) {
  return tier.to == null ? `${tier.from}" o más` : `${tier.from}" a ${tier.to}"`
}

/**
 * Valor de 1rem en px en la TV (el mismo cálculo que `html.tv-html` en tv.css):
 * 1/100 del lado largo de una 16:9, dividido por la densidad del tramo.
 */
export function tvRemPx(width: number, height: number, density: number) {
  const vw = width / 100
  const vh = height / 100
  const base = Math.min(Math.max(vw, vh), 1.778 * Math.min(vw, vh))
  return Math.min(40, Math.max(8, base / density))
}
