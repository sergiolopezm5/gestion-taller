import { useCallback, useState, type ReactNode } from 'react'
import * as ToastPrimitive from '@radix-ui/react-toast'
import { CheckCircle2, Info, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ToastContext, type ToastApi, type ToastOptions, type ToastTone } from '@/shared/ui/toast-context'

const TOAST_DURATION_MS = 4000
const ACTION_CLASS =
  'relative inline-flex h-11 shrink-0 items-center rounded-control px-3 font-semibold underline-offset-2 hover:underline lg:h-[30px]'

const TONES: Record<ToastTone, { box: string; tint: string; icon: string; Icon: typeof Info }> = {
  success: { box: 'border-success/40', tint: 'bg-success/10', icon: 'text-success', Icon: CheckCircle2 },
  info: { box: 'border-info/40', tint: 'bg-info/10', icon: 'text-info', Icon: Info },
}

interface ToastItem extends ToastOptions {
  id: number
}

/**
 * Avisos no invasivos (se cierran solos a los 4 s salvo `persistent`, `aria-live` polite). Va dentro del router
 * para que la acción «Ver» use `Link`. En móvil queda sobre la barra inferior; en escritorio, abajo a la derecha.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const toast = useCallback<ToastApi>((options) => {
    setItems((prev) => [...prev, { ...options, id: Date.now() + Math.random() }])
  }, [])

  function remove(id: number) {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }

  return (
    <ToastContext.Provider value={toast}>
      <ToastPrimitive.Provider duration={TOAST_DURATION_MS} label="Avisos" swipeDirection="down">
        {children}
        {items.map((item) => {
          const tone = TONES[item.tone ?? 'success']
          return (
            <ToastPrimitive.Root
              key={item.id}
              type="background"
              duration={item.persistent ? Infinity : undefined}
              onOpenChange={(open) => {
                if (!open) remove(item.id)
              }}
              className={cn(
                'pointer-events-auto relative flex items-center gap-3 overflow-hidden rounded-surface border bg-card p-3 text-sm text-foreground shadow-card',
                'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-2',
                tone.box,
              )}
            >
              <span aria-hidden="true" className={cn('pointer-events-none absolute inset-0', tone.tint)} />
              <tone.Icon className={cn('relative h-5 w-5 shrink-0', tone.icon)} aria-hidden="true" />
              <ToastPrimitive.Title className="relative min-w-0 flex-1 font-medium">{item.title}</ToastPrimitive.Title>
              {item.action ? (
                <ToastPrimitive.Action asChild altText={item.action.label}>
                  {item.action.to !== undefined ? (
                    <Link to={item.action.to} className={ACTION_CLASS}>
                      {item.action.label}
                    </Link>
                  ) : (
                    <Button type="button" variant="ghost" className={ACTION_CLASS} onClick={item.action.onClick}>
                      {item.action.label}
                    </Button>
                  )}
                </ToastPrimitive.Action>
              ) : null}
              <ToastPrimitive.Close
                aria-label="Cerrar aviso"
                className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-muted-foreground hover:bg-muted lg:h-[30px] lg:w-[30px]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          )
        })}
        <ToastPrimitive.Viewport
          className={cn(
            'pointer-events-none fixed inset-x-3 z-[70] m-0 flex list-none flex-col gap-2 p-0 outline-none',
            'bottom-[calc(var(--mobile-nav-height)+var(--safe-area-bottom)+0.75rem)]',
            'md:inset-x-auto md:bottom-4 md:right-4 md:w-96',
          )}
        />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  )
}
