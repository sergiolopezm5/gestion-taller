import { useQuery } from '@tanstack/react-query'
import { getVehicleFluidsRequest } from '@/features/vehicleFluids/api/vehicle-fluids-api'
import { queryKeys } from '@/shared/api/query-keys'

/** Perfiles guardados y si el taller puede consultar. Sin matrícula válida no pide nada. */
export function useVehicleFluids(plate: string | null) {
  return useQuery({
    queryKey: queryKeys.vehicleFluids(plate ?? ''),
    queryFn: () => getVehicleFluidsRequest(plate as string),
    enabled: Boolean(plate),
  })
}
