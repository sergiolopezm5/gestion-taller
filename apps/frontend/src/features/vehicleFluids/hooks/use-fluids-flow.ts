import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  lookupFluidsRequest,
  selectFluidsRequest,
  selectIadaTypeRequest,
} from '@/features/vehicleFluids/api/vehicle-fluids-api'
import {
  fluidsFlowReducer,
  initialFluidsFlowState,
  type FluidsFlowAction,
} from '@/features/vehicleFluids/hooks/fluids-flow-reducer'
import type { FluidSourceName, SelectResult } from '@/features/vehicleFluids/model/types'
import { ApiError, getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'

function payloadOf(error: unknown): { code?: string; retryAfterSeconds?: number } {
  if (error instanceof ApiError && error.payload && typeof error.payload === 'object') {
    return error.payload as { code?: string; retryAfterSeconds?: number }
  }
  return {}
}

/**
 * Flujo de consulta de fluidos de una matrícula válida. Nada se pide solo: cada paso sale de un
 * botón. `start(source)` busca en la fuente elegida (nunca en cascada, D-450); con una sola
 * variante se elige sola; con varias abre el diálogo. Tras elegir, el cruce con IADA decide si
 * hace falta otro diálogo.
 */
export function useFluidsFlow(plate: string | null) {
  const queryClient = useQueryClient()
  const [state, dispatch] = useReducer(fluidsFlowReducer, initialFluidsFlowState)
  // Otra matrícula (la OT cambia de vehículo): el flujo de la anterior se descarta, diálogos incluidos.
  const [flowPlate, setFlowPlate] = useState(plate)
  if (flowPlate !== plate) {
    setFlowPlate(plate)
    dispatch({ type: 'RESET' })
  }
  const plateRef = useRef(plate)
  useLayoutEffect(() => {
    plateRef.current = plate
  }, [plate])
  /** `dispatch` atado a la matrícula: una respuesta en vuelo de la anterior no toca el estado. */
  const send = useCallback(
    (action: FluidsFlowAction) => {
      if (plateRef.current === plate) dispatch(action)
    },
    [plate],
  )
  /** Un 400 «no verificado» repite la búsqueda una sola vez por acción del usuario. */
  const retriedRef = useRef(false)
  const lastSourceRef = useRef<FluidSourceName | undefined>(undefined)
  /** Fuente cuyo cruce abrió el diálogo de IADA; sin ella, IADA se abrió a mano desde su logo. */
  const iadaOriginRef = useRef<FluidSourceName | undefined>(undefined)

  const refresh = useCallback(
    async () => {
      if (plate) await queryClient.invalidateQueries({ queryKey: queryKeys.vehicleFluids(plate) })
    },
    [plate, queryClient],
  )

  const handleError = useCallback(
    (error: unknown, retry?: () => Promise<void>) => {
      const { code, retryAfterSeconds } = payloadOf(error)
      if (error instanceof ApiError && error.status === 429) {
        send({ type: 'RATE_LIMITED', retryAt: Date.now() + (retryAfterSeconds ?? 3600) * 1000 })
        return
      }
      if (code === 'FLUIDS_VARIANT_NOT_VERIFIED' || code === 'FLUIDS_IADA_NOT_VERIFIED') {
        // Los ids de IADA caducaron: se tiran las listas para que la cascada pida ids nuevos.
        if (code === 'FLUIDS_IADA_NOT_VERIFIED') queryClient.removeQueries({ queryKey: queryKeys.fluidsIadaAll })
        if (!retriedRef.current && retry) {
          retriedRef.current = true
          void retry()
        } else {
          send({ type: 'STALE' })
        }
        return
      }
      send({ type: 'ERROR', message: getErrorMessage(error) })
    },
    [queryClient, send],
  )

  const applySelect = useCallback(
    async (result: SelectResult) => {
      if (result.status !== 'OK') {
        if (result.status === 'DISABLED') {
          send({ type: 'RESET' })
          await refresh()
        } else {
          send({ type: 'UNAVAILABLE', tried: lastSourceRef.current ? [lastSourceRef.current] : [], reason: 'unavailable' })
        }
        return
      }
      await refresh()
      // Respuesta de otra matrícula (la OT cambió de vehículo): no toca el origen del cruce de la nueva.
      if (plateRef.current !== plate) return
      const iada = result.iada
      iadaOriginRef.current = lastSourceRef.current
      if (iada.status === 'AMBIGUOUS') send({ type: 'IADA_CHOOSE', candidates: iada.candidates, preselect: iada.preselect })
      else if (iada.status === 'NONE') send({ type: 'IADA_CHOOSE', candidates: [], preselect: iada.preselect })
      else if (iada.status === 'UNAVAILABLE') send({ type: 'IADA_UNAVAILABLE' })
      else send({ type: 'DONE' })
    },
    [plate, refresh, send],
  )

  const lookup = useCallback(
    async (source: FluidSourceName): Promise<void> => {
      if (!plate) return
      lastSourceRef.current = source
      send({ type: 'LOOKUP_START' })
      try {
        const result = await lookupFluidsRequest({ plate, source })
        if (result.status === 'DISABLED') {
          send({ type: 'RESET' })
          await refresh()
        } else if (result.status !== 'OK') {
          send({
            type: 'UNAVAILABLE',
            tried: result.tried.length > 0 ? result.tried : [source],
            reason: result.status === 'NOT_FOUND' ? 'not-found' : 'unavailable',
          })
        } else if (result.variants.length === 1) {
          await selectVariant(result.source, result.variants[0].sourceVehicleId)
        } else if (result.variants.length === 0) {
          send({ type: 'UNAVAILABLE', tried: [result.source], reason: 'not-found' })
        } else {
          send({ type: 'VARIANTS', source: result.source, variants: result.variants })
        }
      } catch (error) {
        handleError(error)
      }
    },
    // `selectVariant` se declara después y solo usa refs y callbacks estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plate, refresh, handleError, send],
  )

  const selectVariant = useCallback(
    async (source: FluidSourceName, sourceVehicleId: string): Promise<void> => {
      if (!plate) return
      lastSourceRef.current = source
      send({ type: 'SELECT_START' })
      try {
        await applySelect(await selectFluidsRequest({ plate, source, sourceVehicleId }))
      } catch (error) {
        handleError(error, () => lookup(source))
      }
    },
    [plate, applySelect, handleError, lookup, send],
  )

  const selectIadaType = useCallback(
    async (typeId: string): Promise<void> => {
      if (!plate) return
      send({ type: 'SELECT_START' })
      try {
        const result = await selectIadaTypeRequest({ plate, typeId })
        if (result.status === 'OK') {
          await refresh()
          send({ type: 'DONE' })
        } else if (result.status === 'DISABLED') {
          send({ type: 'RESET' })
          await refresh()
        } else {
          send({ type: 'IADA_UNAVAILABLE' })
        }
      } catch (error) {
        // Ids de IADA caducados: si el diálogo salió de un cruce, se repite esa fuente; si se abrió
        // a mano, no hay a qué volver y queda «caducado» con los proveedores a mano.
        const origin = iadaOriginRef.current
        handleError(error, origin ? () => lookup(origin) : undefined)
      }
    },
    [plate, refresh, handleError, lookup, send],
  )

  /** Acción del usuario (botón): reinicia el reintento de «no verificado». */
  const start = useCallback(
    (source: FluidSourceName) => {
      retriedRef.current = false
      void lookup(source)
    },
    [lookup],
  )

  const chooseVariant = useCallback(
    (source: FluidSourceName, sourceVehicleId: string) => {
      retriedRef.current = false
      void selectVariant(source, sourceVehicleId)
    },
    [selectVariant],
  )

  const chooseIadaType = useCallback(
    (typeId: string) => {
      retriedRef.current = false
      void selectIadaType(typeId)
    },
    [selectIadaType],
  )

  /** «Elegir en IADA»: abre la cascada marca → modelo → tipo sin candidatos. */
  const openIada = useCallback(() => {
    iadaOriginRef.current = undefined
    send({ type: 'IADA_CHOOSE', candidates: [] })
  }, [send])
  const cancel = useCallback(() => send({ type: 'RESET' }), [send])

  // El 429 deja la tarjeta sin botón hasta que pasa el tiempo indicado.
  const retryAt = state.step === 'rate-limited' ? state.retryAt : null
  useEffect(() => {
    if (retryAt == null) return
    const timer = setTimeout(() => send({ type: 'RESET' }), Math.max(0, retryAt - Date.now()))
    return () => clearTimeout(timer)
  }, [retryAt, send])

  return { state, start, chooseVariant, chooseIadaType, openIada, cancel }
}
