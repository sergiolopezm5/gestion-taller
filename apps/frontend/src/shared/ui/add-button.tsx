import type { ComponentProps } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Estilo canónico de «+ Añadir»: borde discontinuo primario y fondo `primary/5` (igual que `AddTagMenu size="control"`). */
export const ADD_BUTTON_CLASS_NAME =
  'gap-1.5 border-dashed border-primary/40 bg-primary/5 text-primary shadow-none hover:bg-primary/10 hover:text-primary active:bg-primary/15'

export function AddButton({ className, children, ...props }: Omit<ComponentProps<typeof Button>, 'variant' | 'size'>) {
  return (
    <Button type="button" variant="outline" size="sm" className={cn(ADD_BUTTON_CLASS_NAME, className)} {...props}>
      <Plus className="h-4 w-4" aria-hidden="true" />
      {children}
    </Button>
  )
}
