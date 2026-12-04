import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { lookupRequest } from '@/features/assistant/api/assistant-api'
import type { DoubtOption, LookupKind } from '@/features/assistant/model/types'
import { queryKeys } from '@/shared/api/query-keys'

export const LOOKUP_PAGE_SIZE = 20
const DEBOUNCE_MS = 250

/**
 * Búsqueda en servidor para un buscador de dudas. `setText` se llama con lo que se escribe; la
 * petición sale tras una pausa y solo si hay texto. Conserva los resultados anteriores mientras llegan los nuevos.
 */
export function useLookup(kind: LookupKind, enabled = true) {
  const [text, setText] = useState('')
  const [debounced, setDebounced] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(text.trim()), DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [text])

  const active = text.trim().length > 0
  const query = useQuery({
    queryKey: queryKeys.assistantLookup(kind, debounced, LOOKUP_PAGE_SIZE),
    queryFn: () => lookupRequest(kind, debounced, LOOKUP_PAGE_SIZE),
    enabled: enabled && debounced.length > 0 && active,
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  })

  const items: DoubtOption[] = query.data?.items ?? []
  const total = query.data?.total ?? 0
  return {
    setText,
    /** Hay texto escrito: se muestran los resultados del servidor en vez de las opciones iniciales. */
    searching: active && debounced.length > 0,
    items,
    total,
    hasMore: total > items.length,
    loading: active && (text.trim() !== debounced || query.isFetching),
    failed: query.isError,
  }
}
