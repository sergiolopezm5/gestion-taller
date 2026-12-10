import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, FileSignature } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { captureWorkOrderConsentRequest } from '@/features/workOrders/api/work-orders-api'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { getWorkOrderCustomerName } from '@/features/workOrders/lib/work-order-display'
import { queryKeys } from '@/shared/api/query-keys'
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
  const [signatureImageDataUrl, setSignatureImageDataUrl] = useState<string | null>(null)
  const [signerName, setSignerName] = useState(getWorkOrderCustomerName(order) ?? '')
  const [signatureResetKey, setSignatureResetKey] = useState(0)
  const consent = order.consent ?? null

  const mutation = useMutation({
    mutationFn: () => {
      const payload = buildConsentSignaturePayload(signatureImageDataUrl, signerName)
      if (!payload) throw new Error('La firma está vacía.')
      return captureWorkOrderConsentRequest(order.id, payload)
    },
    onSuccess: async () => {
      setSignatureImageDataUrl(null)
      setSignatureResetKey((prev) => prev + 1)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(order.id) }),
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
      ])
    },
  })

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
      <div className="space-y-1">
        <Label htmlFor={`consent-signer-${order.id}`}>Nombre del firmante</Label>
        <Input
          id={`consent-signer-${order.id}`}
          value={signerName}
          onChange={(event) => setSignerName(event.target.value)}
          placeholder="Opcional"
        />
      </div>

      <SignaturePadField resetKey={signatureResetKey} onChange={setSignatureImageDataUrl} />

      {mutation.error ? <p className="text-sm text-destructive">{mutation.error.message}</p> : null}

      <Button
        type="button"
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending || !signatureImageDataUrl}
      >
        {mutation.isPending ? 'Guardando firma...' : 'Guardar firma'}
      </Button>
    </CollapsibleSection>
  )
}
