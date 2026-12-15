import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  canRequestProductImage,
  useFluidProductImage,
} from '@/features/vehicleFluids/hooks/use-fluid-product-image'
import type { FluidKind, FluidProduct, FluidProfileSource } from '@/features/vehicleFluids/model/types'

/**
 * Recomendado ~96 px y alternativas ~64 px; tamaño fijo para que nada salte al cargar. El `lg:` hace
 * falta: el tamaño por defecto de `Button` trae `lg:h-[30px]`.
 */
const THUMB_SIZE = {
  lg: 'size-24 lg:size-24',
  sm: 'size-16 lg:size-16',
} as const

export type FluidProductImageSize = keyof typeof THUMB_SIZE

/**
 * Miniatura del bote, pulsable para ampliarla, con el nombre (`children`) debajo. Solo el aceite de
 * motor y el refrigerante con imagen en el servidor la piden; si no hay o falla, queda solo el nombre, sin hueco.
 */
export function FluidProductImage({
  product,
  kind,
  source,
  fetchedAt,
  plate,
  size,
  children,
  className,
}: {
  product: FluidProduct
  kind: FluidKind
  source: FluidProfileSource
  fetchedAt: string
  plate: string | null | undefined
  size: FluidProductImageSize
  children: ReactNode
  className?: string
}) {
  const image = useFluidProductImage({
    plate,
    source,
    productId: product.productId,
    fetchedAt,
    enabled: canRequestProductImage(kind, product),
  })
  // Un blob que el navegador no sabe pintar cuenta como «sin imagen».
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null)
  const src = image.src && image.src !== brokenSrc ? image.src : null

  return (
    <div className={cn('flex min-w-0 flex-col items-start gap-1', className)} data-testid="fluid-product">
      {image.status === 'loading' ? (
        <Skeleton className={THUMB_SIZE[size]} data-testid="fluid-product-image-loading" />
      ) : null}
      {image.status === 'ready' && src ? (
        <Dialog>
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="outline"
              aria-label={`Ampliar imagen de ${product.name}`}
              className={cn('shrink-0 bg-muted/40 p-1', THUMB_SIZE[size])}
              data-testid="fluid-product-image"
            >
              <img
                src={src}
                alt=""
                className="size-full object-contain"
                onError={() => setBrokenSrc(src)}
              />
            </Button>
          </DialogTrigger>
          <DialogContent closeOnOutside aria-describedby={undefined} className="max-w-lg gap-3 p-4 pt-14">
            <img
              src={src}
              alt=""
              className="mx-auto max-h-[70dvh] w-full rounded-control bg-muted/40 object-contain"
              data-testid="fluid-product-image-large"
            />
            <DialogTitle className="break-words text-center text-base">{product.name}</DialogTitle>
          </DialogContent>
        </Dialog>
      ) : null}
      {children}
    </div>
  )
}
