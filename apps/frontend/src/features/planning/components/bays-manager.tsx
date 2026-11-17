import { useState, type FormEvent } from 'react'
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useBays, useCreateBay, useUpdateBay } from '@/features/planning/hooks/use-planning'
import { BAY_TYPE_LABELS } from '@/features/planning/model/labels'
import type { BayType } from '@/features/planning/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

export function BaysManager() {
  const { prompt } = useAppAlert()
  const baysQuery = useBays()
  const createMutation = useCreateBay()
  const updateMutation = useUpdateBay()
  const [name, setName] = useState('')
  const [type, setType] = useState<BayType>('LIFT')
  const [error, setError] = useState<string | null>(null)
  const busy = createMutation.isPending || updateMutation.isPending

  async function run(action: () => Promise<unknown>) {
    setError(null)
    try {
      await action()
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    await run(async () => {
      await createMutation.mutateAsync({ name: name.trim(), type })
      setName('')
    })
  }

  async function rename(id: string, current: string) {
    const next = await prompt({
      title: 'Renombrar',
      input: { label: 'Nombre', defaultValue: current, required: true },
      confirmAction: { label: 'Guardar' },
    })
    if (!next || next.trim() === current) return
    await run(() => updateMutation.mutateAsync({ id, payload: { name: next.trim() } }))
  }

  const bays = baysQuery.data ?? []

  return (
    <div className="space-y-3">
      <form onSubmit={create} className="flex flex-wrap gap-2">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Nombre, p. ej. Elevador 1"
          maxLength={60}
          className="max-w-xs"
          aria-label="Nombre del elevador o puesto"
        />
        <Select value={type} onChange={(event) => setType(event.target.value as BayType)} className="w-40" aria-label="Tipo">
          {(Object.keys(BAY_TYPE_LABELS) as BayType[]).map((value) => (
            <option key={value} value={value}>
              {BAY_TYPE_LABELS[value]}
            </option>
          ))}
        </Select>
        <Button type="submit" disabled={!name.trim() || busy} className="gap-1.5">
          <Plus className="h-4 w-4" /> Añadir
        </Button>
      </form>
      {error ? <ErrorState message={error} /> : null}
      {baysQuery.isLoading ? <LoadingState label="Cargando…" /> : null}
      {baysQuery.data && bays.length === 0 ? (
        <EmptyState title="Sin elevadores ni puestos" subtitle="Añádelos si quieres que la agenda reserve elevador para los trabajos que lo necesitan." />
      ) : null}
      {bays.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {bays.map((bay) => (
            <li key={bay.id} className={cn('flex items-center gap-3 rounded-surface border bg-card p-3', !bay.isActive && 'opacity-60')}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{bay.name}</p>
                <p className="text-xs text-muted-foreground">
                  {BAY_TYPE_LABELS[bay.type]}
                  {!bay.isActive ? ' · desactivado' : ''}
                </p>
              </div>
              <Button type="button" variant="ghost" size="icon" disabled={busy} onClick={() => void rename(bay.id, bay.name)} aria-label={`Renombrar ${bay.name}`}>
                <Pencil className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={busy}
                onClick={() => void run(() => updateMutation.mutateAsync({ id: bay.id, payload: { isActive: !bay.isActive } }))}
                aria-label={bay.isActive ? `Desactivar ${bay.name}` : `Reactivar ${bay.name}`}
              >
                {bay.isActive ? <Archive className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
