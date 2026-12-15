import { useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ClipboardList, Plus, Sparkles, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DurationInput } from '@/shared/ui/duration-input'
import { CharCount } from '@/shared/ui/char-count'
import { queryKeys } from '@/shared/api/query-keys'
import { getServiceTemplatesRequest } from '@/features/serviceTemplates/api/service-templates-api'
import { calculateTemplateEstimatedMinutes } from '@/features/serviceTemplates/lib/template-calculations'
import { estimateJobsRequest } from '@/features/estimations/api/estimations-api'
import { EstimateSuggestion } from '@/features/estimations/components/estimate-suggestion'
import type { EstimateResponse, JobEstimateView } from '@/features/estimations/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import {
  createPlannedServiceDraft,
  getPlannedServiceDurationMinutes,
  splitPlannedServiceDuration,
  validatePlannedServices,
} from '@/features/workOrderServices/lib/planned-services'
import type { PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'

/** Límite del nombre del servicio (`name @MaxLength(200)` en cita y OT). */
const SERVICE_NAME_MAX = 200

/** Mismo estilo que "+ Nueva etiqueta". */
const DASHED_CHIP_CLASS =
  'inline-flex h-7 touch-manipulation items-center gap-1 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 text-[11px] font-medium text-primary hover:bg-primary/10 active:bg-primary/15 lg:h-[30px] lg:text-xs'

/** Errores por servicio (mismo orden que `rows`), p. ej. los de react-hook-form o los del servidor. */
export type PlannedServiceFieldErrors = { name?: string; duration?: string; description?: string }

export function PlannedServicesEditor({
  formId,
  rows,
  onRowsChange,
  showValidationErrors,
  allowEmpty = false,
  allowAddDescription = true,
  estimation,
  errors,
  onRowBlur,
}: {
  formId: string
  rows: PlannedServiceDraft[]
  onRowsChange: Dispatch<SetStateAction<PlannedServiceDraft[]>>
  showValidationErrors: boolean
  allowEmpty?: boolean
  /** Muestra «Añadir descripción» en cada servicio. Las descripciones ya existentes se ven siempre (D-428). */
  allowAddDescription?: boolean
  /**
   * Errores que pinta el formulario padre (por posición). Si se pasan, sustituyen a la validación
   * interna que se activa con `showValidationErrors`; quien no los pasa no cambia.
   */
  errors?: Array<PlannedServiceFieldErrors | undefined>
  /** Se llama al salir del nombre de un servicio (para validar al salir del campo). */
  onRowBlur?: (index: number) => void
  /** Activa "Estimar tiempos" (histórico del taller + IA) para el vehículo indicado. */
  estimation?: {
    vehicleId: string | null
    /** Algún trabajo aceptado necesita elevador. */
    onRequiresBay?: (required: boolean) => void
  }
}) {
  const [estimates, setEstimates] = useState<EstimateResponse | null>(null)
  const [openDescriptions, setOpenDescriptions] = useState<Set<string>>(() => new Set())
  const estimateMutation = useMutation({ mutationFn: estimateJobsRequest, onSuccess: setEstimates })
  const estimableRows = rows.filter((row) => row.name.trim().length >= 2)

  function estimateFor(row: PlannedServiceDraft): JobEstimateView | null {
    const result = estimates?.jobs.find((job) => job.key === row.rowId)
    // Si se ha cambiado el nombre después de estimar, la sugerencia ya no vale.
    return result && result.name.trim() === row.name.trim() ? result : null
  }

  function acceptEstimate(rowId: string, job: JobEstimateView) {
    const suggestion = job.suggestion
    if (!suggestion) return
    onRowsChange((previous) =>
      previous.map((row) =>
        row.rowId === rowId
          ? {
              ...row,
              ...splitPlannedServiceDuration(suggestion.minutes),
              estimate: {
                estimateId: suggestion.estimateId,
                source: suggestion.source,
                confidence: suggestion.confidence,
                minutes: suggestion.minutes,
                requiresBay: suggestion.requiresBay,
              },
            }
          : row,
      ),
    )
    if (suggestion.requiresBay) estimation?.onRequiresBay?.(true)
  }

  function acceptAll() {
    for (const row of rows) {
      const job = estimateFor(row)
      if (job?.suggestion && row.estimate?.estimateId !== job.suggestion.estimateId) acceptEstimate(row.rowId, job)
    }
  }

  const pendingSuggestions = rows.filter((row) => {
    const job = estimateFor(row)
    return job?.suggestion && row.estimate?.estimateId !== job.suggestion.estimateId
  }).length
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

  const showDescription = (row: PlannedServiceDraft) => Boolean(row.description) || openDescriptions.has(row.rowId)

  const runEstimate = () => {
    if (!estimation) return
    estimateMutation.mutate({
      vehicleId: estimation.vehicleId,
      jobs: estimableRows.map((row) => ({
        key: row.rowId,
        name: row.name.trim(),
        description: row.description.trim() || null,
      })),
    })
  }

  return (
    <section className="space-y-3 rounded-surface border bg-background p-3 sm:p-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <ClipboardList className="h-4 w-4 text-muted-foreground" />
          Servicios a realizar
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">Cada servicio se incorporará a la OT con su tiempo estimado.</p>
      </div>

      <div className="space-y-2">
        {rows.map((row, index) => {
          const matchedTemplate = (templatesQuery.data ?? []).find(
            (template) => template.name.trim().toLowerCase() === row.name.trim().toLowerCase(),
          )
          const external = errors?.[index]
          const nameError = errors ? external?.name : showValidationErrors ? validationErrors[row.rowId]?.name : undefined
          const durationError = errors ? external?.duration : showValidationErrors ? validationErrors[row.rowId]?.duration : undefined
          const descriptionError = errors ? external?.description : undefined
          const nameId = `${formId}-service-${row.rowId}-name`
          const errorId = `${formId}-service-${row.rowId}-error`
          const countId = `${formId}-service-${row.rowId}-count`
          const descriptionId = `${formId}-service-${row.rowId}-description`
          const job = estimateFor(row)
          const totalMinutes =
            row.durationHours === '' && row.durationMinutes === '' ? null : getPlannedServiceDurationMinutes(row)
          const canDelete = allowEmpty || rows.length > 1

          return (
            <div key={row.rowId} className="rounded-control border bg-muted/10 p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id={nameId}
                  value={row.name}
                  maxLength={SERVICE_NAME_MAX}
                  onChange={(event) => handleNameChange(row.rowId, event.target.value)}
                  onBlur={() => onRowBlur?.(index)}
                  placeholder="Ej. Revisión pre ITV / Sustituir pastillas delanteras"
                  aria-label={`Servicio ${index + 1}`}
                  aria-invalid={Boolean(nameError) || undefined}
                  aria-describedby={[nameError || durationError ? errorId : null, countId].filter(Boolean).join(' ')}
                  className="h-10 min-w-0 flex-1 basis-full sm:basis-0 lg:h-10"
                />
                <div className="ml-auto flex items-center gap-1 sm:ml-0">
                  <DurationInput
                    variant="inline"
                    label={`Duración del servicio ${index + 1}`}
                    value={totalMinutes}
                    invalid={Boolean(durationError)}
                    onChange={(minutes) => updateRow(row.rowId, splitPlannedServiceDuration(minutes ?? ''))}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10 shrink-0 text-destructive hover:text-destructive"
                    onClick={() => removeRow(row.rowId)}
                    disabled={!canDelete}
                    title="Eliminar servicio"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span className="sr-only">Eliminar servicio {index + 1}</span>
                  </Button>
                </div>
              </div>

              <div className="mt-1 flex items-start gap-2">
                {nameError || durationError ? (
                  <p id={errorId} className="min-w-0 flex-1 text-xs text-destructive">
                    {[nameError, durationError].filter(Boolean).join(' ')}
                  </p>
                ) : null}
                <CharCount id={countId} value={row.name} max={SERVICE_NAME_MAX} className="ml-auto" />
              </div>

              {matchedTemplate || job || (allowAddDescription && !showDescription(row)) ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {matchedTemplate ? (
                    <span className="inline-flex h-7 items-center rounded-full bg-primary/10 px-2 text-xs text-primary lg:h-[30px]">
                      Plantilla: {matchedTemplate.name}
                    </span>
                  ) : null}
                  {job ? (
                    <EstimateSuggestion
                      job={job}
                      accepted={row.estimate?.estimateId === job.suggestion?.estimateId}
                      onAccept={() => acceptEstimate(row.rowId, job)}
                    />
                  ) : null}
                  {allowAddDescription && !showDescription(row) ? (
                    <button
                      type="button"
                      className={DASHED_CHIP_CLASS}
                      onClick={() => setOpenDescriptions((current) => new Set(current).add(row.rowId))}
                    >
                      <Plus className="h-3 w-3" />
                      Añadir descripción
                    </button>
                  ) : null}
                </div>
              ) : null}

              {showDescription(row) ? (
                <div className="mt-2">
                  <label htmlFor={descriptionId} className="sr-only">
                    Descripción del servicio {index + 1}
                  </label>
                  <Textarea
                    id={descriptionId}
                    autoFocus={!row.description}
                    value={row.description}
                    onChange={(event) => updateRow(row.rowId, { description: event.target.value })}
                    aria-invalid={Boolean(descriptionError) || undefined}
                    aria-describedby={descriptionError ? `${descriptionId}-error` : undefined}
                    onBlur={() => {
                      if (!row.description.trim()) {
                        setOpenDescriptions((current) => {
                          const next = new Set(current)
                          next.delete(row.rowId)
                          return next
                        })
                      }
                    }}
                    rows={2}
                    className="min-h-16 lg:min-h-16"
                    placeholder="Detalle operativo o síntoma asociado a este servicio…"
                  />
                  {descriptionError ? (
                    <p id={`${descriptionId}-error`} className="mt-1 text-xs text-destructive">
                      {descriptionError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="gap-1.5 border-primary text-primary hover:bg-primary/10 hover:text-primary"
            onClick={() => onRowsChange((previous) => [...previous, createPlannedServiceDraft({ durationMinutes: 60 })])}
          >
            <Plus className="h-4 w-4" />
            Añadir servicio
          </Button>
          {estimation ? (
            <Button
              type="button"
              variant="secondary"
              className="gap-1.5"
              disabled={estimableRows.length === 0 || estimateMutation.isPending}
              onClick={runEstimate}
            >
              <Sparkles className="h-4 w-4" />
              {estimateMutation.isPending ? 'Estimando…' : estimates ? 'Volver a estimar' : 'Estimar tiempos'}
            </Button>
          ) : null}
          {estimation && pendingSuggestions > 1 ? (
            <Button type="button" variant="ghost" onClick={acceptAll}>
              Usar las {pendingSuggestions} sugerencias
            </Button>
          ) : null}
        </div>
        {estimation ? (
          estimateMutation.error ? (
            <p className="text-xs text-destructive">{getErrorMessage(estimateMutation.error)}</p>
          ) : estimates?.aiMessage ? (
            <p className="text-xs text-muted-foreground">{estimates.aiMessage}</p>
          ) : !estimates ? (
            <p className="text-xs text-muted-foreground">
              “Estimar tiempos” usa los tiempos reales de tu taller{estimation.vehicleId ? ' para este vehículo' : ''} y, si está
              activada, la IA.
            </p>
          ) : null
        ) : null}
      </div>
    </section>
  )
}
