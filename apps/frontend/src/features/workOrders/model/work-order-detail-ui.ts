export type WorkOrderDetailTab = 'work' | 'inspections' | 'procurement' | 'tiempo' | 'planning' | 'history'

/**
 * Contador de la pestaña «Trabajos»: nº de servicios de la OT, principal incluido («General de la OT»
 * no es un servicio). Con un solo servicio no se muestra contador (0).
 */
export function getWorkTabCount(services: readonly unknown[]): number {
  return services.length > 1 ? services.length : 0
}
