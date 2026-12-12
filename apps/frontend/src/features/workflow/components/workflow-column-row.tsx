import { useMemo } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Form, FormField, FormItem, FormMessage, TextFormField } from '@/components/ui/form'
import {
  workflowColumnFieldPayload,
  workflowColumnNumericFields,
  workflowColumnSchema,
  workflowColumnToValues,
  type WorkflowColumnValues,
} from '@/features/workflow/model/workflow-column-form-schema'
import { WORKFLOW_LIMITS } from '@/features/workflow/model/limits'
import type { UpdateWorkflowColumnDto, WorkflowColumn } from '@/features/workflow/model/types'
import { TONE_CLASSES, WORK_ORDER_STATUS_LABELS, WORK_ORDER_STATUS_TONES } from '@/features/workOrders/model/status'
import { useInlineRowForm } from '@/shared/forms/use-inline-row-form'
import { isFinalStatus } from '@/shared/lib/status-alert'
import { DurationInput } from '@/shared/ui/duration-input'
import { cn } from '@/lib/utils'

/**
 * Fila de una columna del tablero: un formulario propio que guarda el nombre o el aviso al salir
 * del campo, solo si es válido y cambió (D-383). El error del servidor va a su campo.
 */
export function WorkflowColumnRow({
  column,
  index,
  total,
  busy,
  onUpdate,
  onMove,
  onToggleArchive,
  onError,
}: {
  column: WorkflowColumn
  index: number
  total: number
  busy: boolean
  onUpdate: (id: string, payload: UpdateWorkflowColumnDto) => Promise<WorkflowColumn>
  onMove: (index: number, delta: -1 | 1) => void
  onToggleArchive: (column: WorkflowColumn) => void
  onError: (message: string) => void
}) {
  const values = useMemo(() => workflowColumnToValues(column), [column])
  const { form, commit, rowProps } = useInlineRowForm<WorkflowColumnValues>({
    schema: workflowColumnSchema,
    values,
    rowId: column.id,
    numericFields: workflowColumnNumericFields,
    save: async (name, value) =>
      workflowColumnToValues(await onUpdate(column.id, workflowColumnFieldPayload(name, String(value)))),
    onError,
  })
  const statusLabel = WORK_ORDER_STATUS_LABELS[column.mappedStatus]

  return (
    <li className={cn('space-y-2 py-2', column.isArchived && 'opacity-60')}>
      <Form {...form}>
        <div {...rowProps} className="space-y-2">
          <div className="flex items-start gap-2">
            <span
              className={cn('mt-4 h-2.5 w-2.5 shrink-0 rounded-full', TONE_CLASSES[WORK_ORDER_STATUS_TONES[column.mappedStatus]].dot)}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <TextFormField
                name="name"
                label={<span className="sr-only">Nombre de la columna {statusLabel}</span>}
                max={WORKFLOW_LIMITS.columnName}
              />
              <p className="text-xs text-muted-foreground">
                Estado: {statusLabel}
                {column.count ? ` · ${column.count} órdenes` : ''}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy || index === 0}
              onClick={() => onMove(index, -1)}
              aria-label="Subir"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy || index === total - 1}
              onClick={() => onMove(index, 1)}
              aria-label="Bajar"
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy}
              onClick={() => onToggleArchive(column)}
              aria-label={column.isArchived ? 'Mostrar columna' : 'Ocultar columna'}
              title={column.isArchived ? 'Mostrar en el tablero' : 'Ocultar del tablero'}
            >
              {column.isArchived ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
          {isFinalStatus(column.mappedStatus) ? null : (
            <FormField
              name="alertAfterMinutes"
              render={({ field, fieldState }) => (
                <FormItem className="pl-[1.125rem]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">Avisar tras</span>
                    <DurationInput
                      variant="inline"
                      dense
                      label={`Avisar tras · ${column.name}`}
                      value={field.value}
                      invalid={Boolean(fieldState.error)}
                      disabled={busy}
                      onChange={(minutes) => field.onChange(minutes === null ? '' : String(minutes))}
                      onCommit={() => {
                        field.onBlur()
                        void commit('alertAfterMinutes')
                      }}
                    />
                    {column.alertAfterMinutes ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          form.setValue('alertAfterMinutes', '')
                          void commit('alertAfterMinutes')
                        }}
                      >
                        Quitar aviso
                      </Button>
                    ) : null}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
        </div>
      </Form>
    </li>
  )
}
