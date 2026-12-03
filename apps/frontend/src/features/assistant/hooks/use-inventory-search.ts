import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getInventorySearchRequest } from '@/features/inventory/api/inventory-api'
import { queryKeys } from '@/shared/api/query-keys'

const DEBOUNCE_MS = 250
const LIMIT = 10

/** Búsqueda de artículos del inventario para elegir el material (solo roles que pueden: ver `canSearchInventory`). */
export function useInventorySearch(enabled: boolean) {
  const [text, setText] = useState('')
  const [debounced, setDebounced] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(text.trim()), DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [text])

  const active = text.trim().length > 0
  const query = useQuery({
    queryKey: queryKeys.inventorySearch(debounced, LIMIT),
    queryFn: () => getInventorySearchRequest({ q: debounced, limit: LIMIT }),
    enabled: enabled && debounced.length > 0 && active,
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  })

  return {
    setText,
    searching: active && debounced.length > 0,
    items: query.data ?? [],
    loading: active && (text.trim() !== debounced || query.isFetching),
    failed: query.isError,
  }
}
