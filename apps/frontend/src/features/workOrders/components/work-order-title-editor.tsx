import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Pencil } from 'lucide-react'
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { useUpdateWorkOrderPlanningInfo } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import { getWorkOrderTitle } from '@/features/workOrders/lib/work-order-display'
import { WORK_ORDER_LIMITS } from '@/features/workOrders/model/limits'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import {
  workOrderTitleSchema,
  type WorkOrderTitleValues,
} from '@/features/workOrders/model/work-order-inline-schemas'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

const MAX_LENGTH = WORK_ORDER_LIMITS.title

/**
 * Título de la OT (lo que se ve en el kanban). Se edita pulsándolo: Enter o
 * salir del campo guarda, Esc cancela y vacío lo quita (se vuelve a ver la matrícula).
 */
export function WorkOrderTitleEditor({
  order,
  readOnly,
  className,
}: {
  order: WorkOrderDetail
  readOnly?: boolean
  className?: string
}) {
  const { alert } = useAppAlert()
  const mutation = useUpdateWorkOrderPlanningInfo()
  const [editing, setEditing] = useState(false)
  const form = useForm<WorkOrderTitleValues>({
    resolver: zodResolver(workOrderTitleSchema),
    defaultValues: { title: '' },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [pending, setPending] = useState<string | null>(null)
  // Esc desmonta el campo y algunos navegadores disparan el blur al quitarlo: así no guarda.
  const cancelledRef = useRef(false)
  const current = order.title?.trim() ?? ''
  // Mientras se guarda se enseña lo escrito, para que no "salte" al valor anterior.
  const shown = mutation.isPending && pending !== null ? pending : current
  const textClass = 'break-words text-base font-semibold leading-snug text-foreground md:text-lg'

  if (readOnly) {
    return <h2 className={cn(textClass, 'min-w-0', className)}>{getWorkOrderTitle({ ...order, title: shown })}</h2>
  }

  function startEditing() {
    cancelledRef.current = false
    form.reset({ title: current })
    setEditing(true)
  }

  async function commit() {
    if (cancelledRef.current) return
    const next = form.getValues('title').trim().slice(0, MAX_LENGTH)
    if (!(await form.trigger('title'))) return
    setEditing(false)
    if (next === current) return
    setPending(next)
    try {
      await mutation.mutateAsync({ id: order.id, payload: { title: next || null } })
    } catch (error) {
      const banner = applyServerErrors(form, error)
      if (banner) {
        await alert({ tone: 'danger', title: 'No se pudo cambiar el título', description: banner })
      } else {
        // El servidor rechazó el título: se vuelve al campo con su error.
        setEditing(true)
        void focusFirstError()
      }
    } finally {
      setPending(null)
    }
  }

  if (editing) {
    return (
      <Form {...form}>
        <FormField
          name="title"
          render={({ field }) => (
            <FormItem className={cn('min-w-0', className)}>
              <FormControl>
                <Input
                  {...field}
                  autoFocus
                  maxLength={MAX_LENGTH}
                  placeholder="Título de la orden (p. ej. Cambio de embrague)"
                  aria-label="Título de la orden"
                  onFocus={(event) => event.currentTarget.select()}
                  onBlur={() => {
                    field.onBlur()
                    void commit()
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      event.currentTarget.blur()
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      cancelledRef.current = true
                      setEditing(false)
                    }
                  }}
                  className="h-11 min-w-0 text-base font-semibold md:text-lg lg:h-9"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </Form>
    )
  }

  return (
    <button
      type="button"
      onClick={startEditing}
      title="Cambiar el título"
      className={cn(
        'group -mx-1.5 flex min-w-0 items-start gap-1.5 rounded-md px-1.5 py-0.5 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <span className={cn(textClass, 'min-w-0', !shown && 'font-medium text-muted-foreground')}>
        {shown || 'Añadir título'}
      </span>
      <Pencil
        className={cn(
          'mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:group-focus-visible:opacity-100',
          !shown && 'md:opacity-100',
        )}
        aria-hidden="true"
      />
      <span className="sr-only">Editar título</span>
    </button>
  )
}
