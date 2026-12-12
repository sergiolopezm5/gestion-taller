import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { checkPlacementsRequest } from '@/features/planning/api/planning-api'
import { isVisitDated, isVisitLocked, visitStartIso, type VisitDraft } from '@/features/planning/lib/visits'
import type { PlacementCheckItem, PlacementConflict } from '@/features/planning/model/types'

/**
 * Avisos de las visitas que se están editando (solapes, fuera de horario,
 * ausencias…), comprobadas contra la agenda y entre sí. No bloquea nada.
 * Las visitas de solo día (con fecha y sin hora) no se comprueban: no ocupan un tramo de hora ni un elevador.
 */
export function useVisitConflicts(visits: VisitDraft[], excludeSlotIds: string[] = [], fallbackLabel = 'Esta visita') {
  const items = useMemo<PlacementCheckItem[]>(
    () =>
      visits
        .filter((visit) => isVisitDated(visit) && !isVisitLocked(visit))
        .map((visit) => ({
          key: visit.key,
          ...(visit.id ? { slotId: visit.id } : {}),
          startAt: visitStartIso(visit)!,
          durationMinutes: Math.max(5, Math.round(visit.durationMinutes)),
          ...(visit.mechanicId ? { mechanicId: visit.mechanicId } : {}),
          ...(visit.bayId ? { bayId: visit.bayId } : {}),
          requiresBay: visit.requiresBay,
          label: visit.label.trim() || fallbackLabel,
        })),
    [visits, fallbackLabel],
  )
  const serialized = JSON.stringify(items)
  const [debounced, setDebounced] = useState(serialized)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(serialized), 350)
    return () => clearTimeout(timer)
  }, [serialized])

  const excludeKey = excludeSlotIds.join(',')
  const query = useQuery({
    queryKey: ['capacity', 'check-placements', debounced, excludeKey],
    queryFn: () => checkPlacementsRequest(JSON.parse(debounced) as PlacementCheckItem[], excludeSlotIds),
    enabled: debounced !== '[]',
    staleTime: 10_000,
    placeholderData: keepPreviousData,
  })

  const byKey = useMemo(() => {
    const map = new Map<string, { startAt: string; endAt: string; conflicts: PlacementConflict[] }>()
    const current = new Map(items.map((item) => [item.key, item.startAt]))
    for (const result of query.data?.items ?? []) {
      // Solo vale si corresponde a la hora actual de la visita (no a una anterior).
      const start = current.get(result.key)
      if (start && new Date(start).getTime() === new Date(result.startAt).getTime()) map.set(result.key, result)
    }
    return map
  }, [query.data, items])

  return {
    conflictsFor: (key: string) => byKey.get(key)?.conflicts ?? [],
    endFor: (key: string) => byKey.get(key)?.endAt ?? null,
    /** Avisos que piden confirmación al guardar (los informativos no). */
    blocking: [...byKey.entries()].flatMap(([key, value]) =>
      value.conflicts.filter((conflict) => !conflict.info).map((conflict) => ({ key, conflict })),
    ),
    isChecking: query.isFetching || serialized !== debounced,
  }
}
