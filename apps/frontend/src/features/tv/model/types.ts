import type { ShopDay } from '@/features/workflow/model/shop-day-types'

export type DisplayScreenTheme = 'DARK' | 'LIGHT'

export type DisplayScreen = {
  id: string
  name: string
  theme: DisplayScreenTheme
  /** Pulgadas de la TV (decide cuántas tarjetas caben por página). */
  sizeInches: number | null
  tokenPreview: string
  lastSeenAt: string | null
  revokedAt: string | null
  createdAt: string
  /** Solo al crear o regenerar. */
  token?: string
}

export type TvPayload = {
  serverVersion: string
  screen: { name: string; theme: DisplayScreenTheme; sizeInches?: number | null }
  shop: { name: string | null; logoUrl: string | null; brandColor: string | null }
  rotationSeconds: number
  day: ShopDay
}
