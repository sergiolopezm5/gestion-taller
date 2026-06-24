import type { WorkOrderConsentSignatureDto } from '@/features/workOrders/model/types'

export const WORK_ORDER_CONSENT_TEXT =
  'El cliente autoriza al taller a realizar los trabajos de diagnosis, mantenimiento o reparación indicados en la orden de trabajo.'

export function buildConsentSignaturePayload(
  signatureImageDataUrl: string | null,
  signerName?: string,
): WorkOrderConsentSignatureDto | undefined {
  if (!signatureImageDataUrl) return undefined

  return {
    signatureImageDataUrl,
    signerName: signerName?.trim() || null,
    signedAt: new Date().toISOString(),
    captureMethod: 'CANVAS',
    consentTextSnapshot: WORK_ORDER_CONSENT_TEXT,
  }
}
