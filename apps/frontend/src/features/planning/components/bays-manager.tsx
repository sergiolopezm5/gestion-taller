import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, TextFormField } from '@/components/ui/form'
import { Select } from '@/components/ui/select'
import { useBays, useCreateBay, useUpdateBay } from '@/features/planning/hooks/use-planning'
import { bayFormSchema, type BayFormValues } from '@/features/planning/model/bay-form-schema'
import { BAY_LIMITS } from '@/features/planning/model/limits'
import { BAY_TYPE_LABELS } from '@/features/planning/model/labels'
import type { BayType } from '@/features/planning/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

export function BaysManager() {
  const { prompt } = useAppAlert()
  const baysQuery = useBays()
  const createMutation = useCreateBay()
  const updateMutation = useUpdateBay()
  const [error, setError] = useState<string | null>(null)
  const busy = createMutation.isPending || updateMutation.isPending
  const form = useForm<BayFormValues>({
    resolver: zodResolver(bayFormSchema),
    defaultValues: { name: '', type: 'LIFT' },
    mode: 'onTouched',
    shouldFocusError: false,
  })

  async function run(action: () => Promise<unknown>) {
    setError(null)
    try {
      await action()
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  const create = formSubmitHandler(form, async (values) => {
    if (busy) return
    setError(null)
    try {
      await createMutation.mutateAsync({ name: values.name, type: values.type })
      form.reset({ name: '', type: values.type })
    } catch (nextError) {
      setError(applyServerErrors(form, nextError) ?? null)
      void focusFirstError(document.getElementById('create-bay-form'))
    }
  })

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
      <Form {...form}>
        <form id="create-bay-form" noValidate onSubmit={create} className="flex flex-wrap items-start gap-2">
          <TextFormField
            name="name"
            label={<span className="sr-only">Nombre del elevador o puesto</span>}
            max={BAY_LIMITS.name}
            placeholder="Nombre, p. ej. Elevador 1"
            className="min-w-0 max-w-xs flex-1"
          />
          <FormField
            control={form.control}
            name="type"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Select
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    className="w-40"
                    aria-label="Tipo"
                  >
                    {(Object.keys(BAY_TYPE_LABELS) as BayType[]).map((value) => (
                      <option key={value} value={value}>
                        {BAY_TYPE_LABELS[value]}
                      </option>
                    ))}
                  </Select>
                </FormControl>
              </FormItem>
            )}
          />
          <Button type="submit" disabled={busy} className="gap-1.5">
            <Plus className="h-4 w-4" /> Añadir
          </Button>
        </form>
      </Form>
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
