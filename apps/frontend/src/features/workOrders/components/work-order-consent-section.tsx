import { useCallback, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CheckCircle2, FileSignature } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { captureWorkOrderConsentRequest } from '@/features/workOrders/api/work-orders-api'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { getWorkOrderCustomerName } from '@/features/workOrders/lib/work-order-display'
import { WORK_ORDER_LIMITS } from '@/features/workOrders/model/limits'
import {
  workOrderConsentSchema,
  type WorkOrderConsentValues,
} from '@/features/workOrders/model/work-order-inline-schemas'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'
import { CollapsibleSection } from '@/shared/ui/collapsible-section'

function formatSignedAt(value?: string | null) {
  if (!value) return null
  return new Date(value).toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

export function WorkOrderConsentSection({ order }: { order: WorkOrderDetail }) {
  const queryClient = useQueryClient()
  const readOnly = useWorkOrderReadOnly()
  const [signatureResetKey, setSignatureResetKey] = useState(0)
  const [serverMessage, setServerMessage] = useState<string>()
  const consent = order.consent ?? null
  const form = useForm<WorkOrderConsentValues>({
    resolver: zodResolver(workOrderConsentSchema),
    defaultValues: { signerName: getWorkOrderCustomerName(order) ?? '', signatureImageDataUrl: null },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const signatureImageDataUrl = useWatch({ control: form.control, name: 'signatureImageDataUrl' })
  const setSignatureImage = useCallback(
    (dataUrl: string | null) => form.setValue('signatureImageDataUrl', dataUrl),
    [form],
  )

  const mutation = useMutation({
    mutationFn: (values: WorkOrderConsentValues) => {
      const payload = buildConsentSignaturePayload(values.signatureImageDataUrl, values.signerName)
      if (!payload) throw new Error('La firma está vacía.')
      return captureWorkOrderConsentRequest(order.id, payload)
    },
    onSuccess: async () => {
      form.setValue('signatureImageDataUrl', null)
      setSignatureResetKey((prev) => prev + 1)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(order.id) }),
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
      ])
    },
  })

  const formId = `consent-form-${order.id}`
  // Sin <form>: el botón valida y envía. Los errores del servidor van a su campo o al aviso de abajo.
  const save = form.handleSubmit(
    async (values) => {
      setServerMessage(undefined)
      try {
        await mutation.mutateAsync(values)
      } catch (error) {
        setServerMessage(applyServerErrors(form, error, (path) => (path.startsWith('signerName') ? 'signerName' : undefined)))
        void focusFirstError(document.getElementById(formId))
      }
    },
    () => void focusFirstError(document.getElementById(formId)),
  )

  // OT facturada: la firma pendiente ya no se puede recoger.
  if (readOnly && !consent) return null

  if (consent) {
    return (
      <section className="rounded-surface border border-success/25 bg-success/5 p-3">
        <div className="flex items-start gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-success/10 text-success">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">Consentimiento firmado</p>
            <p className="text-xs text-muted-foreground">
              {[
                consent.signerName ? `Firmante: ${consent.signerName}` : null,
                formatSignedAt(consent.signedAt),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <img
              src={consent.signatureImageDataUrl}
              alt="Firma del cliente"
              className="mt-3 max-h-28 rounded-md border bg-card object-contain p-2"
            />
          </div>
        </div>
      </section>
    )
  }

  // Pendiente: tarjeta plegada de una línea; al pulsarla se despliega el formulario (D-317).
  return (
    <CollapsibleSection
      icon={<FileSignature />}
      title="Consentimiento pendiente"
      warning="Pulsa para recoger la firma del cliente"
      className="border-warning/30"
    >
      <Form {...form}>
        <div id={formId} className="space-y-4">
          <TextFormField
            name="signerName"
            label="Nombre del firmante"
            max={WORK_ORDER_LIMITS.consentSignerName}
            placeholder="Opcional"
          />

          <SignaturePadField resetKey={signatureResetKey} onChange={setSignatureImage} />

          {serverMessage ? (
            <p role="alert" className="text-sm text-destructive">
              {serverMessage}
            </p>
          ) : null}

          <Button
            type="button"
            onClick={() => void save()}
            disabled={mutation.isPending || !signatureImageDataUrl}
          >
            {mutation.isPending ? 'Guardando firma...' : 'Guardar firma'}
          </Button>
        </div>
      </Form>
    </CollapsibleSection>
  )
}
