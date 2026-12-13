import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from 'react'
import { useQuery } from '@tanstack/react-query'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { getInventorySearchRequest } from '@/features/inventory/api/inventory-api'
import type { InventorySearchItem } from '@/features/inventory/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { cn } from '@/lib/utils'

const DROPDOWN_HEADER_HEIGHT = 41
const DROPDOWN_ROW_HEIGHT = 56
const DROPDOWN_EMPTY_HEIGHT = 40
const DROPDOWN_LIST_PADDING = 8
const DROPDOWN_VISIBLE_ROWS = 5
const DROPDOWN_VIEWPORT_MARGIN = 8

function resizeTextarea(node: HTMLTextAreaElement | null) {
  if (!node) return
  node.style.height = '0px'
  node.style.height = `${Math.max(node.scrollHeight, 32)}px`
}

function resolveDropdownWidth(value?: number | string, fallback = 360) {
  if (typeof value === 'number') return `${value}px`
  if (typeof value === 'string' && value.trim()) return value
  return `${fallback}px`
}

function normalizeSearchValue(value?: string | null) {
  return (value ?? '').toLowerCase()
}

export function MaterialLookupInput({
  value,
  searchBy,
  placeholder,
  className,
  onInputChange,
  onFreeTextChange,
  onBlurCommit,
  onPick,
  dropdownWidth,
  align = 'start',
  multiline = false,
  id,
  maxLength,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: {
  value: string
  searchBy: 'sku' | 'name'
  placeholder?: string
  className?: string
  onInputChange?: (value: string) => void
  onFreeTextChange: (value: string) => void
  onBlurCommit?: () => void
  onPick: (item: InventorySearchItem) => void
  dropdownWidth?: number | string
  align?: 'start' | 'end'
  multiline?: boolean
  /** Para colgarlo de un `FormControl`: id, estado de error y descripción se pasan al input. */
  id?: string
  maxLength?: number
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState(value)
  const [debouncedQuery, setDebouncedQuery] = useState(value)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [contentWidth, setContentWidth] = useState<number | null>(null)
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    setQuery(value)
  }, [value])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250)
    return () => window.clearTimeout(timer)
  }, [query])

  useLayoutEffect(() => {
    if (!multiline) return
    resizeTextarea(fieldRef.current as HTMLTextAreaElement | null)
  }, [multiline, query])

  const updateContentWidth = useCallback(() => {
    const node = fieldRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const raw = resolveDropdownWidth(dropdownWidth, searchBy === 'name' ? 420 : 360)
    const parsed = Number.parseFloat(raw)
    const preferredWidth = Number.isFinite(parsed) ? parsed : rect.width
    setContentWidth(Math.max(rect.width, preferredWidth))
  }, [dropdownWidth, searchBy])

  useEffect(() => {
    updateContentWidth()
  }, [open, query, multiline, updateContentWidth])

  useEffect(() => {
    if (!open) return
    updateContentWidth()

    const node = fieldRef.current
    if (!node || typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(() => updateContentWidth())
    observer.observe(node)
    return () => observer.disconnect()
  }, [open, updateContentWidth])

  const normalizedQuery = debouncedQuery.trim()

  const searchQuery = useQuery({
    queryKey: queryKeys.inventorySearch(normalizedQuery, 10),
    queryFn: () => getInventorySearchRequest({ q: normalizedQuery, limit: 10 }),
    enabled: open,
    placeholderData: (previous) => previous,
  })

  const results = useMemo(() => {
    const list = searchQuery.data ?? []
    const normalized = normalizedQuery.toLowerCase()
    if (!normalized) return list
    if (searchBy === 'sku') {
      return list
        .slice()
        .sort(
          (a, b) =>
            Number(normalizeSearchValue(b.sku).includes(normalized)) -
            Number(normalizeSearchValue(a.sku).includes(normalized)),
        )
    }
    return list
      .slice()
      .sort(
        (a, b) =>
          Number(normalizeSearchValue(b.name).includes(normalized)) -
          Number(normalizeSearchValue(a.name).includes(normalized)),
      )
  }, [searchBy, searchQuery.data, normalizedQuery])

  const dropdownMetrics = useMemo(() => {
    const visibleItems = Math.min(results.length, DROPDOWN_VISIBLE_ROWS)
    const listHeight = results.length
      ? visibleItems * DROPDOWN_ROW_HEIGHT + DROPDOWN_LIST_PADDING
      : DROPDOWN_EMPTY_HEIGHT + DROPDOWN_LIST_PADDING
    const estimatedHeight = DROPDOWN_HEADER_HEIGHT + listHeight

    return {
      listHeight,
      estimatedHeight,
    }
  }, [results.length])

  useEffect(() => {
    if (!open) {
      setActiveIndex(-1)
      return
    }

    if (results.length === 0) {
      setActiveIndex(-1)
      return
    }

    setActiveIndex((current) => {
      if (current < 0) return 0
      if (current >= results.length) return results.length - 1
      return current
    })
  }, [open, results.length])

  useEffect(() => {
    if (activeIndex < 0) return
    const activeItem = itemRefs.current[activeIndex]
    activeItem?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const selectItem = useCallback(
    (item: InventorySearchItem) => {
      onPick(item)
      setQuery(searchBy === 'sku' ? item.sku ?? '' : item.name ?? '')
      setActiveIndex(-1)
      setOpen(false)
    },
    [onPick, searchBy],
  )

  const sharedProps = {
    value: query,
    placeholder,
    id,
    maxLength,
    'aria-invalid': ariaInvalid,
    'aria-describedby': ariaDescribedBy,
    className: cn(
      'w-full rounded-md border border-transparent bg-transparent px-2 text-sm hover:border-border focus:border-primary focus:bg-card focus:outline-none',
      multiline ? 'min-h-8 resize-none py-1 leading-tight' : 'h-8',
      className,
    ),
    onFocus: () => {
      setOpen(true)
      updateContentWidth()
    },
    onBlur: () => {
      onFreeTextChange(query)
      onBlurCommit?.()
    },
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const next = event.target.value
      setQuery(next)
      onInputChange?.(next)
      setOpen(true)
    },
    onClick: (event: MouseEvent) => event.stopPropagation(),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      event.stopPropagation()
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setOpen(true)
        if (!results.length) return
        setActiveIndex((current) => {
          if (current < 0) return 0
          return Math.min(current + 1, results.length - 1)
        })
        return
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault()
        if (!results.length) return
        setActiveIndex((current) => {
          if (current < 0) return results.length - 1
          return Math.max(current - 1, 0)
        })
        return
      }

      if (event.key === 'Enter' && open && activeIndex >= 0 && results[activeIndex]) {
        event.preventDefault()
        selectItem(results[activeIndex])
        return
      }

      if (event.key === 'Escape') {
        setOpen(false)
        setActiveIndex(-1)
      }
    },
  }

  return (
    <div className="relative min-w-0" onClick={(event) => event.stopPropagation()}>
      <Popover
        modal={false}
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen)
          if (!nextOpen) setActiveIndex(-1)
        }}
      >
        <PopoverAnchor asChild>
          {multiline ? (
            <textarea
              ref={fieldRef as RefObject<HTMLTextAreaElement>}
              rows={1}
              data-stop-row-click="true"
              {...sharedProps}
            />
          ) : (
            <input
              ref={fieldRef as RefObject<HTMLInputElement>}
              data-stop-row-click="true"
              {...sharedProps}
            />
          )}
        </PopoverAnchor>

        <PopoverContent
          side="bottom"
          align={align}
          sideOffset={0}
          avoidCollisions
          collisionPadding={DROPDOWN_VIEWPORT_MARGIN}
          sticky="partial"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onClick={(event) => event.stopPropagation()}
          className="p-0"
          style={{
            width: contentWidth ? `${contentWidth}px` : undefined,
            maxWidth: `calc(100vw - ${DROPDOWN_VIEWPORT_MARGIN * 2}px)`,
          }}
        >
          <div className="border-b px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
              {normalizedQuery ? 'Inventario' : 'Recientes'}
            </p>
          </div>

          <div className="overflow-y-auto p-1" style={{ maxHeight: `${dropdownMetrics.listHeight}px` }}>
            {searchQuery.isFetching && results.length === 0 ? (
              <p className="px-2 py-2 text-xs text-muted-foreground">Buscando...</p>
            ) : null}

            {!searchQuery.isFetching && results.length === 0 ? (
              <p className="px-2 py-2 text-xs text-muted-foreground">
                {normalizedQuery
                  ? 'Sin coincidencias. Puedes mantener texto libre.'
                  : 'Sin materiales recientes.'}
              </p>
            ) : null}

            {results.map((item, index) => (
              <button
                key={item.inventoryItemId}
                ref={(node) => {
                  itemRefs.current[index] = node
                }}
                type="button"
                className={cn(
                  'flex w-full flex-col items-start rounded-sm px-2 py-2 text-left text-xs hover:bg-muted/20',
                  activeIndex === index && 'bg-muted/20',
                )}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectItem(item)}
              >
                <span className="font-medium text-foreground">
                  {item.sku?.trim() ? item.sku : 'Sin referencia'} · {item.name}
                </span>
                <span className="text-muted-foreground">
                  Stock: {item.onHand} · {item.brand || 'Sin marca'}
                  {item.ean ? ` · EAN ${item.ean}` : ''}
                  {item.manufacturerRef ? ` · Ref ${item.manufacturerRef}` : ''}
                  {item.type ? ` · ${item.type}` : ''}
                </span>
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
