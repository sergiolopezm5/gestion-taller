import { useState, type FormEvent } from 'react'
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useCreateShelf, useShelves, useUpdateShelf } from '@/features/shelves/hooks/use-shelves'
import { getWorkOrderVehicleBrandModel } from '@/features/workOrders/lib/work-order-display'
import { getErrorMessage } from '@/shared/api/http-client'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

/** Ajustes → Estanterías: huecos donde se dejan los recambios de cada OT. */
export function ShelvesManager() {
  const { prompt, confirm } = useAppAlert()
  const shelvesQuery = useShelves(false)
  const createMutation = useCreateShelf()
  const updateMutation = useUpdateShelf()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const busy = createMutation.isPending || updateMutation.isPending

  async function create(event: FormEvent) {
    event.preventDefault()
    const value = code.trim()
    if (!value) return
    setError(null)
    try {
      await createMutation.mutateAsync(value)
      setCode('')
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  async function rename(id: string, current: string) {
    const next = await prompt({
      title: 'Renombrar estantería',
      input: { label: 'Código', defaultValue: current, required: true },
      confirmAction: { label: 'Guardar' },
    })
    if (!next || next.trim().toUpperCase() === current) return
    setError(null)
    try {
      await updateMutation.mutateAsync({ id, payload: { code: next } })
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  async function toggle(id: string, isActive: boolean) {
    if (isActive) {
      const accepted = await confirm({
        tone: 'warning',
        title: 'Desactivar estantería',
        description: 'Dejará de ofrecerse para nuevas órdenes. Puedes reactivarla cuando quieras.',
        confirmAction: { label: 'Desactivar' },
      })
      if (!accepted) return
    }
    setError(null)
    try {
      await updateMutation.mutateAsync({ id, payload: { isActive: !isActive } })
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  const shelves = shelvesQuery.data ?? []

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Estanterías</h2>
        <p className="text-sm text-muted-foreground">
          Huecos donde se dejan los recambios de cada orden. Al crear una orden se le asigna sola la primera libre; luego
          se puede cambiar desde la orden o desde la vista Hoy del Workflow.
        </p>
      </header>

      <form onSubmit={create} className="flex max-w-md gap-2">
        <Input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Código, p. ej. E-01"
          maxLength={40}
          aria-label="Código de la nueva estantería"
        />
        <Button type="submit" disabled={!code.trim() || busy} className="shrink-0 gap-1.5">
          <Plus className="h-4 w-4" />
          Añadir
        </Button>
      </form>
      {error ? <ErrorState message={error} /> : null}

      {shelvesQuery.isLoading ? <LoadingState label="Cargando estanterías…" /> : null}
      {shelvesQuery.error ? <ErrorState message={shelvesQuery.error.message} /> : null}
      {shelvesQuery.data && shelves.length === 0 ? (
        <EmptyState title="Todavía no hay estanterías" subtitle="Añade la primera con su código (E-01, A3…)." />
      ) : null}

      {shelves.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {shelves.map((shelf) => {
            const assignment = shelf.assignments[0]
            const plate = assignment?.workOrder.vehicle?.plate ?? assignment?.workOrder.vehiclePlateText
            const brandModel = assignment ? getWorkOrderVehicleBrandModel(assignment.workOrder) : ''
            return (
              <li
                key={shelf.id}
                className={cn('flex items-center gap-3 rounded-surface border bg-card p-3', !shelf.isActive && 'opacity-60')}
              >
                <span className="flex h-10 min-w-10 items-center justify-center rounded-control bg-muted px-2 font-mono text-sm font-bold">
                  {shelf.code}
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  {!shelf.isActive ? (
                    <p className="text-muted-foreground">Desactivada</p>
                  ) : assignment ? (
                    <>
                      <p className="truncate font-medium">{plate ?? assignment.workOrder.internalNumber}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[assignment.workOrder.internalNumber, brandModel].filter(Boolean).join(' · ')}
                      </p>
                    </>
                  ) : (
                    <p className="text-success">Libre</p>
                  )}
                </div>
                <Button type="button" variant="ghost" size="icon" disabled={busy} onClick={() => void rename(shelf.id, shelf.code)} aria-label={`Renombrar ${shelf.code}`}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={busy || (shelf.isActive && Boolean(assignment))}
                  onClick={() => void toggle(shelf.id, shelf.isActive)}
                  aria-label={shelf.isActive ? `Desactivar ${shelf.code}` : `Reactivar ${shelf.code}`}
                  title={shelf.isActive && assignment ? 'Está ocupada: libérala antes de desactivarla' : undefined}
                >
                  {shelf.isActive ? <Archive className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                </Button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
