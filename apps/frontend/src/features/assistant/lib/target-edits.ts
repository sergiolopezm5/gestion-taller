import { resolvedNumber } from '@/features/assistant/lib/draft-edits'
import type { DraftAction, ResolvedPatch } from '@/features/assistant/model/types'

/**
 * PATCH para cambiar el objetivo (OT, trabajo, labor, artículo) de fichaje, mano de obra y
 * material. El backend, al cambiar la OT, descarta el trabajo y la labor y los vuelve a elegir:
 * por eso al cambiar de OT se manda solo `workOrderId`.
 */

type WithResolved = Pick<DraftAction, 'resolved'>

/** `serviceId` que deja el material sin trabajo concreto. */
export const NO_SERVICE_ID = 'none'

function str(action: WithResolved, key: string): string | null {
  const value = action.resolved?.[key]
  return typeof value === 'string' && value ? value : null
}

/** Otra OT; `null` si ya es esa. */
export function workOrderPatch(action: WithResolved, workOrderId: string): ResolvedPatch | null {
  return str(action, 'workOrderId') === workOrderId ? null : { workOrderId }
}

/** Fichaje: trabajo elegido (la labor se vuelve a elegir sola). */
export function clockServicePatch(action: WithResolved, serviceId: string): ResolvedPatch | null {
  return str(action, 'workOrderServiceId') === serviceId ? null : { workOrderServiceId: serviceId }
}

/** Fichaje: labor elegida dentro del trabajo actual. */
export function clockLaborPatch(action: WithResolved, laborId: string): ResolvedPatch | null {
  return str(action, 'workOrderServiceLaborId') === laborId ? null : { workOrderServiceLaborId: laborId }
}

/** Mano de obra y material: trabajo de la OT elegido. */
export function jobPatch(action: WithResolved, serviceId: string): ResolvedPatch | null {
  const current = action.resolved?.noService === true ? NO_SERVICE_ID : str(action, 'serviceId')
  return current === serviceId ? null : { serviceId }
}

/** Mano de obra: trabajo nuevo con este nombre (excluye `serviceId`). */
export function newJobNamePatch(action: WithResolved, name: string): ResolvedPatch | null {
  return str(action, 'newServiceName') === name ? null : { newServiceName: name }
}

/** Material: otro artículo del inventario (quita el «pendiente de pedir»). */
export function inventoryItemPatch(action: WithResolved, inventoryItemId: string): ResolvedPatch | null {
  return str(action, 'inventoryItemId') === inventoryItemId && action.resolved?.isPlaceholder !== true ? null : { inventoryItemId }
}

/** Material «pendiente de pedir» con este nombre. */
export function placeholderPatch(action: WithResolved, label: string): ResolvedPatch | null {
  return action.resolved?.isPlaceholder === true && str(action, 'placeholderLabel') === label
    ? null
    : { isPlaceholder: true, placeholderLabel: label }
}

/** Texto de la cantidad del material para el resumen («2 L»). */
export function quantityText(action: WithResolved): string | null {
  const quantity = resolvedNumber(action, 'quantity')
  if (quantity === null) return null
  const unit = str(action, 'unit')
  return [String(quantity).replace('.', ','), unit].filter(Boolean).join(' ')
}
