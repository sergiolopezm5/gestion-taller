import type { TenantAppearance } from '@/features/settings/model/types'

export const DEFAULT_APPEARANCE: TenantAppearance = {
  brandColor: '#2575FF',
  ctaColor: '#2575FF',
}

const HEX_COLOR_PATTERN = /^#[0-9A-F]{6}$/
const CACHE_PREFIX = 'gestion-taller:appearance:'
const ACTIVE_CACHE_KEY = `${CACHE_PREFIX}active`

type CachedAppearance = TenantAppearance & { tenantId: string }

export function normalizeHexColor(value: string): string | null {
  const normalized = value.trim().toUpperCase()
  return HEX_COLOR_PATTERN.test(normalized) ? normalized : null
}

export function normalizeAppearance(value: TenantAppearance): TenantAppearance {
  return {
    brandColor: normalizeHexColor(value.brandColor) ?? DEFAULT_APPEARANCE.brandColor,
    ctaColor: normalizeHexColor(value.ctaColor) ?? DEFAULT_APPEARANCE.ctaColor,
  }
}

export function getContrastingForeground(hex: string): '#000000' | '#FFFFFF' {
  const normalized = normalizeHexColor(hex) ?? DEFAULT_APPEARANCE.ctaColor
  const [red, green, blue] = [1, 3, 5].map((offset) =>
    Number.parseInt(normalized.slice(offset, offset + 2), 16) / 255,
  )
  const luminance =
    0.2126 * toLinearChannel(red) +
    0.7152 * toLinearChannel(green) +
    0.0722 * toLinearChannel(blue)
  const whiteContrast = 1.05 / (luminance + 0.05)
  const blackContrast = (luminance + 0.05) / 0.05

  return whiteContrast >= blackContrast ? '#FFFFFF' : '#000000'
}

export function getAccessibleAccent(hex: string): string {
  const normalized = normalizeHexColor(hex) ?? DEFAULT_APPEARANCE.ctaColor

  for (let factor = 1; factor >= 0; factor -= 0.01) {
    const candidate = scaleHexColor(normalized, factor)
    const tintedBackground = mixHexColors('#FAFAFA', candidate, 0.15)
    const contrast = getContrastRatio(candidate, tintedBackground)
    if (contrast >= 4.5) return candidate
  }

  return '#000000'
}

export function applyAppearanceTheme(appearance: TenantAppearance) {
  const normalized = normalizeAppearance(appearance)
  const ctaForeground = getContrastingForeground(normalized.ctaColor)
  const accessibleAccent = getAccessibleAccent(normalized.ctaColor)
  const stateTarget = ctaForeground === '#FFFFFF' ? '#000000' : '#FFFFFF'
  const root = document.documentElement

  root.style.setProperty('--brand', hexToHsl(normalized.brandColor))
  root.style.setProperty(
    '--brand-foreground',
    hexToHsl(getContrastingForeground(normalized.brandColor)),
  )
  root.style.setProperty('--cta', hexToHsl(normalized.ctaColor))
  root.style.setProperty('--cta-foreground', hexToHsl(ctaForeground))
  root.style.setProperty(
    '--cta-hover',
    hexToHsl(mixHexColors(normalized.ctaColor, stateTarget, 0.08)),
  )
  root.style.setProperty(
    '--cta-active',
    hexToHsl(mixHexColors(normalized.ctaColor, stateTarget, 0.15)),
  )
  root.style.setProperty('--primary', hexToHsl(accessibleAccent))
  root.style.setProperty(
    '--primary-foreground',
    hexToHsl(getContrastingForeground(accessibleAccent)),
  )
  root.style.setProperty('--chart-1', hexToHsl(accessibleAccent))
}

export function resetAppearanceTheme() {
  const root = document.documentElement
  for (const property of [
    '--brand',
    '--brand-foreground',
    '--cta',
    '--cta-foreground',
    '--cta-hover',
    '--cta-active',
    '--primary',
    '--primary-foreground',
    '--chart-1',
  ]) {
    root.style.removeProperty(property)
  }

  removeStorageItem(ACTIVE_CACHE_KEY)
}

export function cacheTenantAppearance(tenantId: string, appearance: TenantAppearance) {
  const value: CachedAppearance = {
    tenantId,
    ...normalizeAppearance(appearance),
  }

  setStorageItem(`${CACHE_PREFIX}${tenantId}`, JSON.stringify(value))
  setStorageItem(ACTIVE_CACHE_KEY, JSON.stringify(value))
}

export function readTenantAppearance(tenantId: string): TenantAppearance | null {
  return parseCachedAppearance(getStorageItem(`${CACHE_PREFIX}${tenantId}`), tenantId)
}

export function readActiveAppearance(): TenantAppearance | null {
  return parseCachedAppearance(getStorageItem(ACTIVE_CACHE_KEY))
}

function parseCachedAppearance(value: string | null, tenantId?: string): TenantAppearance | null {
  if (!value) return null

  try {
    const parsed = JSON.parse(value) as Partial<CachedAppearance>
    if (tenantId && parsed.tenantId !== tenantId) return null
    if (typeof parsed.brandColor !== 'string' || typeof parsed.ctaColor !== 'string') return null

    const brandColor = normalizeHexColor(parsed.brandColor)
    const ctaColor = normalizeHexColor(parsed.ctaColor)
    return brandColor && ctaColor ? { brandColor, ctaColor } : null
  } catch {
    return null
  }
}

function hexToHsl(hex: string): string {
  const normalized = normalizeHexColor(hex) ?? DEFAULT_APPEARANCE.ctaColor
  const red = Number.parseInt(normalized.slice(1, 3), 16) / 255
  const green = Number.parseInt(normalized.slice(3, 5), 16) / 255
  const blue = Number.parseInt(normalized.slice(5, 7), 16) / 255
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const delta = max - min
  let hue = 0

  if (delta !== 0) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6)
    if (max === green) hue = 60 * ((blue - red) / delta + 2)
    if (max === blue) hue = 60 * ((red - green) / delta + 4)
  }

  if (hue < 0) hue += 360

  const lightness = (max + min) / 2
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))

  return `${round(hue)} ${round(saturation * 100)}% ${round(lightness * 100)}%`
}

function toLinearChannel(channel: number) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

function getRelativeLuminance(hex: string) {
  const normalized = normalizeHexColor(hex) ?? '#000000'
  const [red, green, blue] = [1, 3, 5].map((offset) =>
    toLinearChannel(Number.parseInt(normalized.slice(offset, offset + 2), 16) / 255),
  )
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function getContrastRatio(first: string, second: string) {
  const firstLuminance = getRelativeLuminance(first)
  const secondLuminance = getRelativeLuminance(second)
  return (
    (Math.max(firstLuminance, secondLuminance) + 0.05) /
    (Math.min(firstLuminance, secondLuminance) + 0.05)
  )
}

function scaleHexColor(hex: string, factor: number) {
  const channels = [1, 3, 5].map((offset) =>
    Math.round(Number.parseInt(hex.slice(offset, offset + 2), 16) * factor),
  )
  return toHexColor(channels)
}

function mixHexColors(source: string, target: string, amount: number) {
  const channels = [1, 3, 5].map((offset) => {
    const from = Number.parseInt(source.slice(offset, offset + 2), 16)
    const to = Number.parseInt(target.slice(offset, offset + 2), 16)
    return Math.round(from + (to - from) * amount)
  })
  return toHexColor(channels)
}

function toHexColor(channels: number[]) {
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

function round(value: number) {
  return Math.round(value * 10_000) / 10_000
}

function getStorageItem(key: string) {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function setStorageItem(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // The theme still works for the current session if storage is unavailable.
  }
}

function removeStorageItem(key: string) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
  }
}
