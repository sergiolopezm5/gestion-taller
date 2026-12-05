import type { ActionDoubt, DraftAction, DraftEntity } from '@/features/assistant/model/types'

/** Parte del `id` tras `<actionKey>.`: `plate`, `jobs.0`, `jobs.0.minutes`… */
export function entitySlot(action: Pick<DraftAction, 'key'>, entity: Pick<DraftEntity, 'id'>): string {
  const prefix = `${action.key}.`
  return entity.id.startsWith(prefix) ? entity.id.slice(prefix.length) : entity.id
}

/** Campos de `doubts` que corresponden a cada dato (`field` de la duda → dato). */
const DOUBT_FIELDS: Record<string, (field: string) => boolean> = {
  plate: (f) => f === 'workOrderId' || f === 'vehicleId',
  workOrder: (f) => f === 'workOrderId',
  job: (f) => f === 'workOrderServiceId' || f === 'workOrderServiceLaborId' || f === 'serviceId',
  minutes: (f) => f === 'minutes',
  material: (f) => f === 'inventoryItemId',
  quantity: (f) => f === 'quantity',
  mechanic: (f) => f === 'mechanicId',
  appointment: (f) => f === 'appointmentId',
  jobs: (f) => f.startsWith('jobs'),
  day: (f) => f === 'slot',
  time: (f) => f === 'slot',
}

/** Duda abierta que afecta a un dato (las `CHOICE` no cuentan: ya hay una opción elegida). */
export function doubtOfEntity(action: Pick<DraftAction, 'key' | 'doubts'>, entity: Pick<DraftEntity, 'id'>): ActionDoubt | null {
  const slot = entitySlot(action, entity)
  const jobs = /^jobs\.(\d+)(\.minutes)?$/.exec(slot)
  const matches = jobs ? (f: string) => f === `jobs[${jobs[1]}].estimatedMinutes` || (!jobs[2] && f === 'jobs') : DOUBT_FIELDS[slot]
  if (!matches) return null
  return action.doubts.find((doubt) => doubt.kind !== 'CHOICE' && matches(doubt.field)) ?? null
}

/** «Elige…» si el backend ofrece opciones; «Falta…» si hay que escribirlo o buscarlo. */
export function doubtPrompt(doubt: ActionDoubt | null): string {
  return (doubt?.options?.length ?? 0) > 0 ? 'Elige…' : 'Falta…'
}
