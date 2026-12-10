import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, FileSignature } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { captureWorkOrderConsentRequest } from '@/features/workOrders/api/work-orders-api'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { getWorkOrderCustomerName } from '@/features/workOrders/lib/work-order-display'
import { queryKeys } from '@/shared/api/query-keys'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'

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
      <section className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
        <div className="flex items-start gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-emerald-900">Consentimiento firmado</p>
            <p className="text-xs text-emerald-800/80">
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
              className="mt-3 max-h-28 rounded-md border bg-white object-contain p-2"
            />
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="space-y-3 rounded-lg border bg-white p-3">
      <div className="flex items-start gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-amber-50 text-amber-700">
          <FileSignature className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-medium">Consentimiento pendiente</p>
          <p className="text-xs text-muted-foreground">
            La OT puede continuar, pero queda pendiente recoger la firma del cliente.
          </p>
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Nombre del firmante</label>
        <Input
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
    </section>
  )
}
