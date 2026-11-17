import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isSuperAdmin } from '@/features/auth/lib/permissions'
import { useAuth } from '@/features/auth/model/auth-store'
import { forceDeleteDocumentRequest } from '@/features/maintenance/api/maintenance-api'
import {
  DANGER_CONFIRMATION_WORD,
  DOCUMENT_TYPE_LABELS,
  FORCE_DELETE_CONSEQUENCES,
  type ForceDeletableDocumentType,
} from '@/features/maintenance/model/types'
import { ApiError, getErrorMessage } from '@/shared/api/http-client'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/** Lo que puede cambiar al borrar un documento de compra (sobre todo si se fuerza). */
const AFFECTED_QUERY_PREFIXES = [
  'purchase-requests',
  'purchase-request-detail',
  'purchase-orders',
  'purchase-order-detail',
  'goods-receipts',
  'goods-receipt-detail',
  'supplier-invoices',
  'supplier-invoice-detail',
  'supplier-returns',
  'supplier-rectification-invoices',
  'inventory',
  'inventory-movements',
  'work-orders',
  'work-order-detail',
]

type DeletableDocument = { id: string; internalNumber: string }

/**
 * Borrar un documento de compra: confirma, intenta el borrado normal y, si
 * está protegido (estado avanzado o vínculos) y quien borra es
 * superadministrador, ofrece forzarlo con una confirmación reforzada.
 */
export function useDocumentDeletion(
  type: ForceDeletableDocumentType,
  deleteRequest: (id: string) => Promise<unknown>,
) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { alert, confirm, prompt } = useAppAlert()
  const superAdmin = isSuperAdmin(user?.role)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const typeLabel = DOCUMENT_TYPE_LABELS[type]

  async function refresh() {
    await Promise.all(
      AFFECTED_QUERY_PREFIXES.map((prefix) => queryClient.invalidateQueries({ queryKey: [prefix] })),
    )
  }

  async function forceDelete(document: DeletableDocument, reason: string) {
    const typed = await prompt({
      tone: 'danger',
      title: `Forzar la eliminación de ${document.internalNumber}`,
      description: [
        `${typeLabel} protegida: ${reason}.`,
        'Como superadministrador puedes borrarla igualmente.',
        FORCE_DELETE_CONSEQUENCES[type],
        'No se puede deshacer.',
      ].join(' '),
      input: {
        label: `Escribe ${DANGER_CONFIRMATION_WORD} para confirmar`,
        placeholder: DANGER_CONFIRMATION_WORD,
        required: true,
        validate: (value) =>
          value.trim().toUpperCase() === DANGER_CONFIRMATION_WORD
            ? null
            : `Escribe ${DANGER_CONFIRMATION_WORD} para continuar.`,
      },
      confirmAction: { label: 'Eliminar definitivamente', variant: 'destructive' },
    })
    if (typed === null) return
    try {
      await forceDeleteDocumentRequest(type, document.id)
      await refresh()
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo eliminar', description: getErrorMessage(error) })
    }
  }

  async function requestDelete(document: DeletableDocument) {
    const accepted = await confirm({
      tone: 'danger',
      title: `Eliminar ${document.internalNumber}`,
      description: `${typeLabel}: se borra definitivamente. No se puede deshacer.`,
      confirmAction: { label: 'Eliminar', variant: 'destructive' },
    })
    if (!accepted) return

    setPendingId(document.id)
    try {
      await deleteRequest(document.id)
      await refresh()
    } catch (error) {
      const reason = getErrorMessage(error)
      // 400/409: el documento está protegido; cualquier otro error es un fallo real.
      const blocked = error instanceof ApiError && (error.status === 400 || error.status === 409)
      if (blocked && superAdmin) {
        await forceDelete(document, reason)
      } else {
        await alert({
          tone: 'danger',
          title: 'No se pudo eliminar',
          description: blocked
            ? `${reason}. Solo un superadministrador puede forzar su eliminación.`
            : reason,
        })
      }
    } finally {
      setPendingId(null)
    }
  }

  return { requestDelete, pendingId }
}
