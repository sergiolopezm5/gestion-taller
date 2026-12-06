import type { ShopDayArrival } from '@/features/workflow/model/shop-day-types'
import { isDayOnly } from '@/shared/lib/date-time'

/** Clave única de una llegada: una cita puede tener visitas con hora y sin hora el mismo día. */
export function tvArrivalKey(arrival: ShopDayArrival) {
  return isDayOnly(arrival) ? `${arrival.appointmentId}:sin-hora` : arrival.appointmentId
}

/** Llegadas de la pantalla: las «sin hora» arriba (D-205) y después las que tienen hora. */
export function tvArrivals(day: { arrivals: ShopDayArrival[]; arrivalsWithoutTime?: ShopDayArrival[] } | undefined) {
  return [...(day?.arrivalsWithoutTime ?? []), ...(day?.arrivals ?? [])]
}
