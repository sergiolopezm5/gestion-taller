import { useMemo, useState } from 'react'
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
  onOpenChange?: (open: boolean) => void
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
  maxVisibleItems = 10,
  clearOptionLabel,
  createLabel,
  onCreateNew,
  createDisabled,
  renderTemporaryContent,
  onOpenChange,
}: EntityPickerProps<T>) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const normalizedSearch = search.trim().toLowerCase()

  const filteredItems = useMemo(() => {
    if (!normalizedSearch) return items
    return items.filter((item) => {
      const labelText = getItemLabel(item)
      const searchText = getItemSearchText?.(item) ?? labelText
      return searchText.toLowerCase().includes(normalizedSearch)
    })
  }, [items, normalizedSearch, getItemLabel, getItemSearchText])

  const selectedItem = useMemo(
    () => items.find((item) => getItemId(item) === value) ?? null,
    [items, value, getItemId],
  )

  const itemHeightPx = 40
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
          if (!nextOpen) {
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
            className={cn(
              'h-10 w-full justify-between px-3 font-normal',
              !selectedItem && 'text-muted-foreground',
            )}
          >
            <span className="truncate text-left">
              {selectedItem ? getItemLabel(selectedItem) : placeholder}
            </span>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-70" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" className="w-[min(420px,calc(100vw-2rem))] p-0">
          <div className="border-b p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                placeholder={searchPlaceholder}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => event.stopPropagation()}
                className="pl-8"
              />
              {search ? (
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    setSearch('')
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  <span className="sr-only">Limpiar búsqueda</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="p-1">
            {clearOptionLabel ? (
              <button
                type="button"
                className={cn(
                  'flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent',
                  !value && 'bg-accent/60',
                )}
                onClick={() => {
                  onSelect(null)
                  setOpen(false)
                }}
              >
                <span className="inline-flex w-4 items-center justify-center">
                  {!value ? <Check className="h-4 w-4" /> : null}
                </span>
                <span className="truncate">{clearOptionLabel}</span>
              </button>
            ) : null}

            <div className="overflow-y-auto" style={{ maxHeight: `${maxListHeight}px` }}>
              {filteredItems.length ? (
                filteredItems.map((item) => {
                  const itemId = getItemId(item)
                  const isSelected = itemId === value
                  return (
                    <button
                      key={itemId}
                      type="button"
                      className={cn(
                        'flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent',
                        isSelected && 'bg-accent/60',
                      )}
                      onClick={() => {
                        onSelect(itemId)
                        setOpen(false)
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
                <div className="px-2 py-4 text-sm text-muted-foreground">{emptyLabel}</div>
              )}
            </div>
          </div>

          {onCreateNew ? (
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
