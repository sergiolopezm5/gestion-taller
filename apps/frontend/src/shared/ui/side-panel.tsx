import type { ReactNode } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { AdaptiveDrawer } from '@/shared/ui/adaptive-drawer'

/**
 * Panel de detalle con pie fijo: hoja inferior (`AdaptiveDrawer`) en móvil y panel lateral
 * (`Sheet`) en escritorio. Mismo cuerpo y pie en ambos.
 */
export function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  footer?: ReactNode
  children: ReactNode
}) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <AdaptiveDrawer open={open} onOpenChange={onOpenChange} title={title} description={description} footer={footer}>
        {children}
      </AdaptiveDrawer>
    )
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md md:py-0">
        <SheetHeader className="shrink-0 space-y-1 border-b p-4 pr-16">
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : <SheetDescription className="sr-only">{title}</SheetDescription>}
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer ? <div className="shrink-0 border-t p-4">{footer}</div> : null}
      </SheetContent>
    </Sheet>
  )
}
