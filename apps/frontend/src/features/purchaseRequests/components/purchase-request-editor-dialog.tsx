import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Form, TextFormField } from '@/components/ui/form'
import {
  createPurchaseRequestRequest,
  updatePurchaseRequestRequest,
} from '@/features/purchaseRequests/api/purchase-requests-api'
import {
  LINE_DRAWER_FIELDS,
  PurchaseRequestLineDrawer,
} from '@/features/purchaseRequests/components/purchase-request-line-drawer'
import { PurchaseRequestLinesMobile } from '@/features/purchaseRequests/components/purchase-request-lines-mobile'
import { PurchaseRequestLinesTable } from '@/features/purchaseRequests/components/purchase-request-lines-table'
import {
  emptyPurchaseRequestLine,
  mapPurchaseRequestServerPath,
  purchaseRequestFormDefaults,
  purchaseRequestFormSchema,
  purchaseRequestPayload,
  type PurchaseRequestFormValues,
  type PurchaseRequestLineValues,
} from '@/features/purchaseRequests/model/purchase-request-form-schema'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { FormModal } from '@/shared/ui/form-modal'

const FORM_ID = 'purchase-request-form'

/** Panel de línea abierto en móvil: la línea nueva se quita al cerrar sin guardar, la existente se restaura. */
type LineEditor = { index: number; isNew: boolean; snapshot: PurchaseRequestLineValues | null } | null

/** Traduce el nuevo orden de ids de la tabla en un único `move` de `useFieldArray` (así se marca sucio). */
function applyRowOrder(currentIds: string[], nextIds: string[], move: (from: number, to: number) => void) {
  const first = currentIds.findIndex((id, index) => id !== nextIds[index])
  if (first < 0) return
  const from = currentIds.indexOf(nextIds[first])
  const attempt = [...currentIds]
  attempt.splice(first, 0, ...attempt.splice(from, 1))
  if (attempt.every((id, index) => id === nextIds[index])) move(from, first)
  else move(first, nextIds.indexOf(currentIds[first]))
}

export function PurchaseRequestEditorDialog({
  open,
  canWrite,
  request,
  initialWorkOrderId,
  initialVehicleId,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  request: PurchaseRequest | null
  initialWorkOrderId?: string | null
  initialVehicleId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const isMobile = useIsMobile()
  const queryClient = useQueryClient()
  const form = useForm<PurchaseRequestFormValues>({
    resolver: zodResolver(purchaseRequestFormSchema),
    defaultValues: purchaseRequestFormDefaults({}),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const { fields, append, remove, move } = useFieldArray({ control: form.control, name: 'lines' })
  const lines = useWatch({ control: form.control, name: 'lines' })
  const { errors, isDirty } = form.formState
  const [serverMessage, setServerMessage] = useState<string>()
  const [lineEditor, setLineEditor] = useState<LineEditor>(null)

  useEffect(() => {
    if (!open) return
    form.reset(purchaseRequestFormDefaults({ request, initialWorkOrderId, initialVehicleId }))
    // Cada apertura empieza sin avisos ni panel de línea abiertos.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setServerMessage(undefined)
    setLineEditor(null)
  }, [form, open, request, initialWorkOrderId, initialVehicleId])

  const mutation = useMutation({
    mutationFn: (values: PurchaseRequestFormValues) => {
      const payload = purchaseRequestPayload(values, !request)
      return request ? updatePurchaseRequestRequest(request.id, payload) : createPurchaseRequestRequest(payload)
    },
    onSuccess: async (savedRequest, values) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchaseRequests })
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders })
      const workOrderIds = Array.from(
        new Set(
          [
            savedRequest.workOrderId ?? undefined,
            request?.workOrderId ?? undefined,
            values.workOrderId || undefined,
            initialWorkOrderId ?? undefined,
          ].filter((value): value is string => Boolean(value)),
        ),
      )
      await Promise.all(
        workOrderIds.map((workOrderId) =>
          queryClient.invalidateQueries({ queryKey: queryKeys.workOrderProcurementSummary(workOrderId) }),
        ),
      )
      onOpenChange(false)
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error, mapPurchaseRequestServerPath))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  })

  // Panel de línea (móvil): edita la línea del formulario en su sitio.
  const openCreateLine = () => {
    append(emptyPurchaseRequestLine(), { shouldFocus: false })
    setLineEditor({ index: lines.length, isNew: true, snapshot: null })
  }
  const openEditLine = (index: number) => {
    const line = form.getValues(`lines.${index}`)
    if (line) setLineEditor({ index, isNew: false, snapshot: { ...line } })
  }
  const saveLine = async () => {
    if (!lineEditor) return
    const paths = LINE_DRAWER_FIELDS.map((field) => `lines.${lineEditor.index}.${field}` as const)
    if (await form.trigger(paths)) {
      setLineEditor(null)
      return
    }
    const dialogs = document.querySelectorAll('[role="dialog"]')
    void focusFirstError(dialogs[dialogs.length - 1])
  }
  const closeLineEditor = () => {
    if (!lineEditor) return
    const { index, isNew, snapshot } = lineEditor
    setLineEditor(null)
    if (isNew) {
      remove(index)
      return
    }
    if (snapshot) {
      form.setValue(`lines.${index}`, snapshot, { shouldDirty: true })
      void form.trigger(LINE_DRAWER_FIELDS.map((field) => `lines.${index}.${field}` as const))
    }
  }
  const deleteEditingLine = () => {
    if (!lineEditor) return
    remove(lineEditor.index)
    setLineEditor(null)
  }

  const linesError = errors.lines?.root?.message ?? errors.lines?.message

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={request ? 'Editar solicitud de compra' : 'Nueva solicitud de compra'}
      description="Crea solicitudes de material para convertirlas luego en pedidos."
      formId={FORM_ID}
      submitLabel={request ? 'Guardar cambios' : 'Crear solicitud'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite}
      errorMessage={serverMessage}
      isDirty={isDirty}
      maxWidthClassName="sm:max-w-5xl"
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate className="space-y-4" onSubmit={submit}>
          <TextFormField name="notes" label="Notas" multiline rows={3} max={L.notes} />

          <div className="space-y-2">
            {isMobile ? (
              <PurchaseRequestLinesMobile
                lines={lines}
                errors={errors.lines}
                onAdd={openCreateLine}
                onEdit={openEditLine}
                onDelete={(index) => remove(index)}
              />
            ) : (
              <PurchaseRequestLinesTable
                rowIds={fields.map((field) => field.id)}
                onAppend={(line) => append(line, { shouldFocus: false })}
                onRemove={(index) => remove(index)}
                onReorder={(orderedIds) =>
                  applyRowOrder(
                    fields.map((field) => field.id),
                    orderedIds,
                    move,
                  )
                }
              />
            )}
            {linesError ? (
              <p data-invalid role="alert" className="text-xs text-destructive">
                {linesError}
              </p>
            ) : null}
          </div>

          <PurchaseRequestLineDrawer
            index={lineEditor?.index ?? null}
            isNew={lineEditor?.isNew ?? false}
            canWrite={canWrite}
            onSave={() => void saveLine()}
            onDelete={deleteEditingLine}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) closeLineEditor()
            }}
          />
        </form>
      </Form>
    </FormModal>
  )
}
