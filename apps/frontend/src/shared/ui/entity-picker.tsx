import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

type EntityPickerProps<T> = {
  label?: string
  placeholder: string
  value: string | null
  items: T[]
  getItemId: (item: T) => string
  getItemLabel: (item: T) => string
  getItemSearchText?: (item: T) => string
  renderItem?: (item: T) => ReactNode
  onSelect: (id: string | null) => void
  searchPlaceholder?: string
  emptyLabel?: string
  disabled?: boolean
  maxVisibleItems?: number
  clearOptionLabel?: string
  createLabel?: string | ((search: string) => string)
  onCreateNew?: (search?: string) => void
  createDisabled?: boolean
  renderTemporaryContent?: () => ReactNode
  renderSearchAddon?: (search: string) => ReactNode
  renderPendingContent?: (pendingId: string) => ReactNode
  onSelectMaybePending?: (id: string) => boolean
  onPendingClose?: (pendingId: string) => void
  onOpenChange?: (open: boolean) => void
  autoFocusSearch?: boolean
  inlineCreate?: boolean
  displayValue?: string
  initialSearch?: string
  onCloseWithSearch?: (text: string) => void
  onClear?: () => void
  invalid?: boolean
  ariaDescribedBy?: string
  /**
   * Búsqueda en servidor: se avisa del texto escrito y la lista (`items`) se muestra tal cual,
   * sin filtrarla en el cliente. El que lo usa aplica el debounce.
   */
  onSearchChange?: (text: string) => void
  /** Con búsqueda en servidor: hay una petición en curso. */
  loading?: boolean
  /** Pie de la lista (p. ej. «Hay más resultados: afina la búsqueda»). */
  listFooter?: ReactNode
}

/**
 * Elegir una opción no escribe en ningún campo: se avisa con un `input` que burbuja (también por
 * el portal de React) para que `useDirtyGuard` del modal que lo contiene note el cambio.
 */
function announceChange(target: HTMLElement) {
  target.dispatchEvent(new Event('input', { bubbles: true }))
}

export function EntityPicker<T>({
  label,
  placeholder,
  value,
  items,
  getItemId,
  getItemLabel,
  getItemSearchText,
  renderItem,
  onSelect,
  searchPlaceholder = 'Buscar...',
  emptyLabel = 'Sin resultados',
  disabled,
  maxVisibleItems = 4,
  clearOptionLabel,
  createLabel,
  onCreateNew,
  createDisabled,
  renderTemporaryContent,
  renderSearchAddon,
  renderPendingContent,
  onSelectMaybePending,
  onPendingClose,
  onOpenChange,
  autoFocusSearch,
  inlineCreate,
  displayValue,
  initialSearch,
  onCloseWithSearch,
  onClear,
  invalid,
  ariaDescribedBy,
  onSearchChange,
  loading,
  listFooter,
}: EntityPickerProps<T>) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [pendingId, setPendingId] = useState<string | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [lockedSide, setLockedSide] = useState<'top' | 'bottom'>('bottom')
  const [sideLocked, setSideLocked] = useState(false)

  useEffect(() => {
    if (open) {
      const frame = requestAnimationFrame(() => {
        const dataSide = contentRef.current?.getAttribute('data-side')
        if (dataSide === 'top' || dataSide === 'bottom') {
          setLockedSide(dataSide)
          setSideLocked(true)
        }
      })
      return () => cancelAnimationFrame(frame)
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSideLocked(false)
      setLockedSide('bottom')
    }
  }, [open])

  useEffect(() => {
    if (open && autoFocusSearch) {
      const timer = setTimeout(() => searchInputRef.current?.focus(), 0)
      return () => clearTimeout(timer)
    }
  }, [open, autoFocusSearch])

  const serverSearch = Boolean(onSearchChange)
  const onSearchChangeRef = useRef(onSearchChange)
  useEffect(() => {
    onSearchChangeRef.current = onSearchChange
  })
  useEffect(() => {
    onSearchChangeRef.current?.(search.trim())
  }, [search])

  const normalizedSearch = search.trim().toLowerCase()

  const filteredItems = useMemo(() => {
    if (serverSearch || !normalizedSearch) return items
    return items.filter((item) => {
      const labelText = getItemLabel(item)
      const searchText = getItemSearchText?.(item) ?? labelText
      return searchText.toLowerCase().includes(normalizedSearch)
    })
  }, [items, serverSearch, normalizedSearch, getItemLabel, getItemSearchText])

  const selectedItem = useMemo(
    () => items.find((item) => getItemId(item) === value) ?? null,
    [items, value, getItemId],
  )

  const itemHeightPx = 52
  const maxListHeight = Math.max(1, maxVisibleItems) * itemHeightPx
  const resolvedCreateLabel =
    typeof createLabel === 'function' ? createLabel(search.trim()) : createLabel

  return (
    <div className="space-y-2">
      {label ? <p className="text-sm font-medium">{label}</p> : null}

      <DropdownMenu
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen)
          onOpenChange?.(nextOpen)
          if (nextOpen) {
            if (initialSearch) setSearch(initialSearch)
          } else {
            if (pendingId) {
              onPendingClose?.(pendingId)
              setPendingId(null)
            }
            if (search.trim()) {
              onCloseWithSearch?.(search.trim())
            }
            setSearch('')
          }
        }}
        modal={false}
      >
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            aria-invalid={invalid || undefined}
            aria-describedby={ariaDescribedBy}
            className={cn(
              'h-10 w-full justify-between px-3 font-normal',
              !selectedItem && !displayValue && 'text-muted-foreground',
              invalid && 'border-destructive focus-visible:ring-destructive',
            )}
          >
            <span className="truncate text-left">
              {selectedItem ? getItemLabel(selectedItem) : (displayValue ?? placeholder)}
            </span>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-70" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          ref={contentRef}
          side={lockedSide}
          avoidCollisions={!sideLocked}
          align="start"
          className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[240px] p-0"
        >
          <div className="border-b p-2">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchInputRef}
                  value={search}
                  placeholder={searchPlaceholder}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    event.stopPropagation()
                    if (event.key === 'Enter' && search.trim()) {
                      event.preventDefault()
                      onCloseWithSearch?.(search.trim())
                      setSearch('')
                      setOpen(false)
                    }
                  }}
                  className={cn('pl-8', search ? 'pr-8' : '')}
                />
                {search ? (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setSearch('')
                      onSelect(null)
                      onClear?.()
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                    <span className="sr-only">Limpiar</span>
                  </button>
                ) : null}
              </div>
              {inlineCreate && onCreateNew ? (
                <button
                  type="button"
                  title={resolvedCreateLabel ?? 'Crear nuevo'}
                  disabled={createDisabled}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-primary bg-background text-primary hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-50"
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    const currentSearch = search.trim()
                    searchInputRef.current?.blur()
                    setSearch('')
                    setOpen(false)
                    onCreateNew(currentSearch)
                  }}
                >
                  <Plus className="h-4 w-4" />
                  <span className="sr-only">{resolvedCreateLabel ?? 'Crear nuevo'}</span>
                </button>
              ) : null}
            </div>
            {renderSearchAddon?.(search) ?? null}
          </div>

          <div className="p-1">
            {clearOptionLabel ? (
              <button
                type="button"
                className={cn(
                  'flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent',
                  !value && 'bg-accent/60',
                )}
                onClick={(event) => {
                  announceChange(event.currentTarget)
                  onSelect(null)
                  onClear?.()
                  setOpen(false)
                }}
              >
                <span className="inline-flex w-4 items-center justify-center">
                  {!value ? <Check className="h-4 w-4" /> : null}
                </span>
                <span className="truncate">{clearOptionLabel}</span>
              </button>
            ) : null}

            <div
              className="touch-pan-y overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
              style={{ maxHeight: `${maxListHeight}px` }}
            >
              {filteredItems.length ? (
                filteredItems.map((item) => {
                  const itemId = getItemId(item)
                  const isSelected = itemId === value
                  return (
                    <button
                      key={itemId}
                      type="button"
                      className={cn(
                        'flex min-h-[52px] w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent',
                        isSelected && 'bg-accent/60',
                      )}
                      onClick={(event) => {
                        announceChange(event.currentTarget)
                        if (itemId === pendingId) {
                          setPendingId(null)
                          setOpen(false)
                          return
                        }
                        onSelect(itemId)
                        if (onSelectMaybePending?.(itemId)) {
                          setPendingId(itemId)
                        } else {
                          setPendingId(null)
                          setOpen(false)
                        }
                      }}
                    >
                      <span className="inline-flex w-4 items-center justify-center">
                        {isSelected ? <Check className="h-4 w-4" /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        {renderItem ? renderItem(item) : <span className="truncate">{getItemLabel(item)}</span>}
                      </span>
                    </button>
                  )
                })
              ) : (
                <div className="px-2 py-4 text-sm text-muted-foreground">
                  {loading ? 'Buscando…' : emptyLabel}
                </div>
              )}
              {listFooter ? <div className="px-2 py-2 text-xs text-muted-foreground">{listFooter}</div> : null}
            </div>
          </div>

          {onCreateNew && !inlineCreate ? (
            <>
              <DropdownMenuSeparator />
              <div className="p-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-9 w-full justify-start text-primary"
                  disabled={createDisabled}
                  onClick={() => {
                    const currentSearch = search.trim()
                    searchInputRef.current?.blur()
                    setSearch('')
                    setOpen(false)
                    onCreateNew(currentSearch)
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  {resolvedCreateLabel ?? 'Crear nuevo'}
                </Button>
              </div>
            </>
          ) : null}

          {pendingId && renderPendingContent ? (
            <>
              <DropdownMenuSeparator />
              <div className="p-3">{renderPendingContent(pendingId)}</div>
            </>
          ) : null}

          {renderTemporaryContent ? (
            <>
              <DropdownMenuSeparator />
              <div className="p-3">{renderTemporaryContent()}</div>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
