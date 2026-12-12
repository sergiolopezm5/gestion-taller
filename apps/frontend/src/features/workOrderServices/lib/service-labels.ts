/** Destino al mover una línea: un servicio, o `null` para «General de la OT». */
export type MoveTarget = { id: string | null; label: string }

export const GENERAL_LABEL = 'General de la OT'
export const PRIMARY_SERVICE_LABEL = 'Servicio principal'

/** Nombre a mostrar de un servicio: el principal sin nombre es «Servicio principal». */
export function getServiceDisplayName(service: { name: string; isDefault: boolean }) {
  return service.name.trim() || (service.isDefault ? PRIMARY_SERVICE_LABEL : 'Servicio sin nombre')
}
