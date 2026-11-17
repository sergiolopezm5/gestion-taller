import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useUpdateWorkOrderPlanningInfo } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import { getWorkOrderTitle } from '@/features/workOrders/lib/work-order-display'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

const MAX_LENGTH = 120

/**
 * Título de la OT (lo que se ve en el kanban). Se edita pulsándolo: Enter o
 * salir del campo guarda, Esc cancela y vacío lo quita (se vuelve a ver la matrícula).
 */
export function WorkOrderTitleEditor({
  order,
  readOnly,
  collapsed,
  className,
}: {
  order: WorkOrderDetail
  readOnly?: boolean
  /** Cabecera plegada: una sola línea recortada. */
  collapsed?: boolean
  className?: string
}) {
  const { alert } = useAppAlert()
  const mutation = useUpdateWorkOrderPlanningInfo()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const current = order.title?.trim() ?? ''
  // Mientras se guarda se enseña lo escrito, para que no "salte" al valor anterior.
  const shown = mutation.isPending && pending !== null ? pending : current
  const textClass = cn(
    'font-semibold leading-snug text-foreground',
    collapsed ? 'truncate text-base' : 'break-words text-base md:text-lg',
  )

  if (readOnly) {
    return <h2 className={cn(textClass, 'min-w-0', className)}>{getWorkOrderTitle({ ...order, title: shown })}</h2>
  }

  function startEditing() {
    setDraft(current)
    setEditing(true)
  }

  async function commit() {
    setEditing(false)
    const next = draft.trim().slice(0, MAX_LENGTH)
    if (next === current) return
    setPending(next)
    try {
      await mutation.mutateAsync({ id: order.id, payload: { title: next || null } })
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo cambiar el título', description: getErrorMessage(error) })
    } finally {
      setPending(null)
    }
  }

  if (editing) {
    return (
      <Input
        autoFocus
        value={draft}
        maxLength={MAX_LENGTH}
        placeholder="Título de la orden (p. ej. Cambio de embrague)"
        aria-label="Título de la orden"
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            setEditing(false)
          }
        }}
        className={cn('h-11 min-w-0 text-base font-semibold md:text-lg lg:h-9', className)}
      />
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
