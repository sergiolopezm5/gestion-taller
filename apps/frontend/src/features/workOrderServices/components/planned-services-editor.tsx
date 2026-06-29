import { useMemo } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ClipboardList, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { queryKeys } from '@/shared/api/query-keys'
import { getServiceTemplatesRequest } from '@/features/serviceTemplates/api/service-templates-api'
import { calculateTemplateEstimatedMinutes } from '@/features/serviceTemplates/lib/template-calculations'
import {
  createPlannedServiceDraft,
  splitPlannedServiceDuration,
  validatePlannedServices,
} from '@/features/workOrderServices/lib/planned-services'
import type { PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'

export function PlannedServicesEditor({
  formId,
  rows,
  onRowsChange,
  showValidationErrors,
  allowEmpty = false,
}: {
  formId: string
  rows: PlannedServiceDraft[]
  onRowsChange: Dispatch<SetStateAction<PlannedServiceDraft[]>>
  showValidationErrors: boolean
  allowEmpty?: boolean
}) {
  const templatesQuery = useQuery({
    queryKey: queryKeys.serviceTemplates('false'),
    queryFn: () => getServiceTemplatesRequest({ archived: 'false' }),
    staleTime: 60_000,
  })
  const validationErrors = useMemo(() => validatePlannedServices(rows), [rows])

  const updateRow = (rowId: string, patch: Partial<PlannedServiceDraft>) => {
    onRowsChange((previous) =>
      previous.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
    )
  }

  const handleNameChange = (rowId: string, name: string) => {
    onRowsChange((previous) =>
      previous.map((row) => {
        if (row.rowId !== rowId) return row
        const normalisedName = name.trim().toLowerCase()
        const template = (templatesQuery.data ?? []).find(
          (candidate) => candidate.name.trim().toLowerCase() === normalisedName,
        )
        if (!template || row.durationHours !== '' || row.durationMinutes !== '') {
          return { ...row, name }
        }
        const estimatedMinutes = calculateTemplateEstimatedMinutes(template)
        return estimatedMinutes > 0
          ? { ...row, name, ...splitPlannedServiceDuration(estimatedMinutes) }
          : { ...row, name }
      }),
    )
  }

  const removeRow = (rowId: string) => {
    onRowsChange((previous) => {
      if (!allowEmpty && previous.length === 1) return previous
      return previous.filter((row) => row.rowId !== rowId)
    })
  }

  return (
    <section className="space-y-4 rounded-lg border bg-background p-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <ClipboardList className="h-4 w-4 text-muted-foreground" />
          Servicios a realizar
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Cada servicio se incorporará a la OT con su tiempo estimado.
        </p>
      </div>

      <div className="space-y-3">
        {rows.map((row, index) => {
          const matchedTemplate = (templatesQuery.data ?? []).find(
            (template) => template.name.trim().toLowerCase() === row.name.trim().toLowerCase(),
          )
          const nameError = showValidationErrors
            ? validationErrors[row.rowId]?.name
            : undefined
          const durationError = showValidationErrors
            ? validationErrors[row.rowId]?.duration
            : undefined
          const nameErrorMobileId = `${formId}-service-${row.rowId}-name-error-mobile`
          const nameErrorDesktopId = `${formId}-service-${row.rowId}-name-error-desktop`
          const durationErrorMobileId = `${formId}-service-${row.rowId}-duration-error-mobile`
          const durationErrorDesktopId = `${formId}-service-${row.rowId}-duration-error-desktop`

          return (
            <div key={row.rowId} className="relative rounded-xl border bg-muted/10 p-3">
              <div className="flex items-center justify-between gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_240px] lg:justify-normal">
                <Label htmlFor={`${formId}-service-${row.rowId}-name`}>
                  Servicio {index + 1} <span className="text-destructive">*</span>
                </Label>
                <Label className="hidden pr-12 lg:block">
                  Duración <span className="text-destructive">*</span>
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 shrink-0 text-destructive hover:text-destructive lg:absolute lg:right-3 lg:top-3"
                  onClick={() => removeRow(row.rowId)}
                  disabled={!allowEmpty && rows.length === 1}
                  title="Eliminar servicio"
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="sr-only">Eliminar servicio {index + 1}</span>
                </Button>
              </div>
              {nameError ? (
                <p id={nameErrorMobileId} className="mt-1 text-xs text-destructive lg:hidden">
                  {nameError}
                </p>
              ) : null}
              {nameError || durationError ? (
                <div className="mt-1 hidden gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_240px]">
                  <div>
                    {nameError ? (
                      <p id={nameErrorDesktopId} className="text-xs text-destructive">
                        {nameError}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    {durationError ? (
                      <p id={durationErrorDesktopId} className="text-xs text-destructive">
                        {durationError}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="mt-3 grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_240px]">
                <div className="min-w-0 space-y-2 lg:pt-[18px]">
                  <Input
                    id={`${formId}-service-${row.rowId}-name`}
                    value={row.name}
                    onChange={(event) => handleNameChange(row.rowId, event.target.value)}
                    placeholder="Ej. Revisión pre ITV / Sustituir pastillas delanteras"
                    className="h-11"
                    aria-invalid={Boolean(nameError) || undefined}
                    aria-describedby={
                      nameError ? `${nameErrorMobileId} ${nameErrorDesktopId}` : undefined
                    }
                  />
                  {matchedTemplate ? (
                    <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                      Coincide con plantilla: {matchedTemplate.name}
                    </span>
                  ) : null}
                </div>

                <div className="space-y-2 lg:space-y-0">
                  <Label className="lg:hidden">
                    Duración <span className="text-destructive">*</span>
                  </Label>
                  {durationError ? (
                    <p
                      id={durationErrorMobileId}
                      className="text-xs text-destructive lg:hidden"
                    >
                      {durationError}
                    </p>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`${formId}-service-${row.rowId}-hours`}
                        className="text-xs text-muted-foreground"
                      >
                        Horas
                      </Label>
                      <Input
                        id={`${formId}-service-${row.rowId}-hours`}
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        value={row.durationHours}
                        onChange={(event) =>
                          updateRow(row.rowId, {
                            durationHours:
                              event.target.value === '' ? '' : Number(event.target.value),
                          })
                        }
                        placeholder="0"
                        className="lg:h-11"
                        aria-invalid={Boolean(durationError) || undefined}
                        aria-describedby={
                          durationError
                            ? `${durationErrorMobileId} ${durationErrorDesktopId}`
                            : undefined
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`${formId}-service-${row.rowId}-minutes`}
                        className="text-xs text-muted-foreground"
                      >
                        Minutos
                      </Label>
                      <Input
                        id={`${formId}-service-${row.rowId}-minutes`}
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max="59"
                        step="1"
                        value={row.durationMinutes}
                        onChange={(event) =>
                          updateRow(row.rowId, {
                            durationMinutes:
                              event.target.value === '' ? '' : Number(event.target.value),
                          })
                        }
                        placeholder="0"
                        className="lg:h-11"
                        aria-invalid={Boolean(durationError) || undefined}
                        aria-describedby={
                          durationError
                            ? `${durationErrorMobileId} ${durationErrorDesktopId}`
                            : undefined
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 space-y-2">
                <Label htmlFor={`${formId}-service-${row.rowId}-description`}>
                  Descripción del servicio
                </Label>
                <textarea
                  id={`${formId}-service-${row.rowId}-description`}
                  value={row.description}
                  onChange={(event) => updateRow(row.rowId, { description: event.target.value })}
                  className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm"
                  placeholder="Detalle operativo o síntoma asociado a este servicio..."
                />
              </div>
            </div>
          )
        })}
      </div>

      <Button
        type="button"
        variant="outline"
        className="w-full border-primary text-primary hover:bg-primary/10 hover:text-primary sm:w-auto"
        onClick={() =>
          onRowsChange((previous) => [
            ...previous,
            createPlannedServiceDraft({ durationMinutes: 60 }),
          ])
        }
      >
        <Plus className="h-4 w-4" />
        Añadir servicio
      </Button>
    </section>
  )
}
