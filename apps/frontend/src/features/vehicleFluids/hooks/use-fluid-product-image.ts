import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getFluidProductImageRequest } from '@/features/vehicleFluids/api/vehicle-fluids-api'
import type { FluidKind, FluidProduct, FluidProfileSource } from '@/features/vehicleFluids/model/types'
import { ApiError } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'

/** La imagen se sirve con `max-age=86400`: la caché de la consulta dura lo mismo. */
const IMAGE_STALE_MS = 24 * 60 * 60 * 1000
const IMAGE_GC_MS = 30 * 60 * 1000
const DEFAULT_RETRY_AFTER_S = 60

type ImageResult = { blob: Blob | null; retryAt?: number }

export type FluidProductImageState = {
  /** `none`: no se pide, no hay imagen o falló; la pantalla enseña solo el nombre. */
  status: 'loading' | 'ready' | 'none'
  src: string | null
}

/** Tipos con imagen del bote: aceite de motor (D-452) y refrigerante (T-0085), igual que el backend. */
export const FLUID_IMAGE_KINDS: ReadonlySet<FluidKind> = new Set<FluidKind>(['ENGINE_OIL', 'COOLANT'])

/** Solo esos tipos, con id y con imagen en el servidor, pueden pedirla (D-465). */
export function canRequestProductImage(kind: FluidKind, product: FluidProduct) {
  return FLUID_IMAGE_KINDS.has(kind) && Boolean(product.productId) && product.imageAvailable === true
}

function readRetryAfterSeconds(payload: unknown) {
  const value = Number((payload as { retryAfterSeconds?: unknown } | undefined)?.retryAfterSeconds)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_RETRY_AFTER_S
}

async function loadImage(params: { plate: string; source: FluidProfileSource; productId: string }): Promise<ImageResult> {
  try {
    return { blob: await getFluidProductImageRequest(params) }
  } catch (error) {
    // 404 es el mismo para cualquier motivo (sin imagen, no autorizado, cola llena): «sin imagen».
    if (error instanceof ApiError && error.status === 404) return { blob: null }
    // 429: tampoco es un error visible, y no se vuelve a pedir hasta que pase la espera.
    if (error instanceof ApiError && error.status === 429) {
      return { blob: null, retryAt: Date.now() + readRetryAfterSeconds(error.payload) * 1000 }
    }
    throw error
  }
}

/**
 * Imagen del bote por el endpoint autenticado (T-0084) como URL `blob:` propia, que se libera al
 * desmontar o al cambiar. `fetchedAt` va en la clave: tras «Actualizar» el perfil cambia y se reintenta.
 */
export function useFluidProductImage({
  plate,
  source,
  productId,
  fetchedAt,
  enabled,
}: {
  plate: string | null | undefined
  source: FluidProfileSource
  productId: string | undefined
  fetchedAt: string
  enabled: boolean
}): FluidProductImageState {
  const active = enabled && Boolean(plate) && Boolean(productId)
  const query = useQuery({
    queryKey: queryKeys.vehicleFluidsImage(source, productId ?? '', plate ?? '', fetchedAt),
    queryFn: () => loadImage({ plate: plate ?? '', source, productId: productId ?? '' }),
    enabled: active,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: IMAGE_GC_MS,
    staleTime: (current) => {
      const retryAt = current.state.data?.retryAt
      return retryAt ? Math.max(0, retryAt - Date.now()) : IMAGE_STALE_MS
    },
  })

  const blob = query.data?.blob ?? null
  const [objectUrl, setObjectUrl] = useState<{ blob: Blob; url: string } | null>(null)
  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    // La URL de objeto es un recurso externo: se crea y se libera aquí (también en StrictMode).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setObjectUrl({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])

  if (!active) return { status: 'none', src: null }
  if (query.isPending) return { status: 'loading', src: null }
  if (!blob) return { status: 'none', src: null }
  // Hasta que el efecto crea la URL del blob actual, se sigue mostrando el hueco de carga.
  if (objectUrl?.blob !== blob) return { status: 'loading', src: null }
  return { status: 'ready', src: objectUrl.url }
}
