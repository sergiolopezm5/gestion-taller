import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { EntityPickerSheet } from '@/shared/ui/entity-picker-sheet'

export type EntityPickerProps<T> = {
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
  /** `maxLength` de la búsqueda (cuando su texto se guarda, p. ej. como nombre de un contacto temporal). */
  searchMaxLength?: number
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

/**
 * Táctil (móvil <768 px o tablet con `pointer: coarse`) abre la capa a pantalla completa sobre el
 * teclado (`EntityPickerSheet`, D-507/D-508); con ratón, el desplegable de siempre.
 */
function useTouchPresentation(): boolean {
  const isMobile = useIsMobile()
  const coarsePointer = useMediaQuery('(pointer: coarse)')
  return isMobile || coarsePointer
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
  searchMaxLength,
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
  autoFocusSearch = true,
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
  // Presentación fijada al abrir (D-437): girar el móvil o cruzar los 767 px con el selector abierto
  // no lo cambia de desplegable a capa (ni lo remonta). Cerrado, sigue al dispositivo.
  const liveTouch = useTouchPresentation()
  const [touch, setTouch] = useState(liveTouch)
  if (!open && touch !== liveTouch) setTouch(liveTouch)
  // Texto con el que se pulsó «crear» en un picker sin `onCloseWithSearch`: vuelve a la búsqueda al
  // reabrirlo si el alta se cancela. Se guarda con el valor de entonces: si cambia (se creó o se eligió
  // algo), ya no aplica.
  const rememberedSearch = useRef<{ text: string; value: string | null } | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  // Input «proxy»: en iOS el teclado solo se abre si se enfoca un campo dentro del propio gesto. Se enfoca
  // al pulsar el selector y, al montarse el buscador real, el foco pasa a él sin cerrar el teclado.
  const proxyInputRef = useRef<HTMLInputElement | null>(null)
  const setSearchInput = useCallback(
    (node: HTMLInputElement | null) => {
      searchInputRef.current = node
      if (node && autoFocusSearch) node.focus({ preventScroll: true })
    },
    [autoFocusSearch],
  )
  const focusProxy = () => {
    if (autoFocusSearch && !disabled && !open) proxyInputRef.current?.focus({ preventScroll: true })
  }
  const contentRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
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
      // Respaldo (apertura con teclado): si el foco no llegó al buscador, se le da aquí.
      const timer = setTimeout(() => {
        if (document.activeElement !== searchInputRef.current) {
          searchInputRef.current?.focus({ preventScroll: true })
        }
      }, 0)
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

  // Flechas: del buscador a la lista y entre opciones; Enter/Espacio eligen (son botones).
  const moveFocus = (event: React.KeyboardEvent, from: 'input' | 'item') => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const itemNodes = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[data-entity-item]') ?? [],
    )
    if (itemNodes.length === 0) return
    event.preventDefault()
    event.stopPropagation()
    if (from === 'input') {
      if (event.key === 'ArrowDown') itemNodes[0].focus()
      return
    }
    const index = itemNodes.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'ArrowDown') itemNodes[Math.min(itemNodes.length - 1, index + 1)]?.focus()
    else if (index <= 0) searchInputRef.current?.focus()
    else itemNodes[index - 1]?.focus()
  }

  /**
   * Apertura y cierre por el usuario (pulsar el selector, Escape, la X de la capa, fuera del menú).
   * Elegir, Enter y «crear» cierran con `setOpen(false)` sin pasar por aquí.
   */
  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    onOpenChange?.(nextOpen)
    if (nextOpen) {
      const remembered = rememberedSearch.current
      if (initialSearch) setSearch(initialSearch)
      else if (remembered && remembered.value === value) setSearch(remembered.text)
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
  }

  /**
   * «Crear»: lo escrito no se pierde si el alta se cancela. Con `onCloseWithSearch` queda como valor
   * temporal (la entidad creada lo reemplaza); sin él, vuelve a la búsqueda al reabrir el picker.
   */
  const startCreate = () => {
    if (!onCreateNew) return
    const currentSearch = search.trim()
    searchInputRef.current?.blur()
    setSearch('')
    setOpen(false)
    if (currentSearch && onCloseWithSearch) {
      rememberedSearch.current = null
      onCloseWithSearch(currentSearch)
    } else {
      rememberedSearch.current = currentSearch ? { text: currentSearch, value } : null
    }
    onCreateNew(currentSearch)
  }

  /** Cuerpo común a las dos presentaciones; `sheet` llena la capa y la lista ocupa el hueco libre. */
  const renderBody = (variant: 'dropdown' | 'sheet') => {
    const sheet = variant === 'sheet'
    const section = (content: ReactNode) =>
      sheet ? (
        <div className="border-t">{content}</div>
      ) : (
        <>
          <DropdownMenuSeparator />
          {content}
        </>
      )

    const searchBlock = (
      <div className={cn('border-b p-2', sheet && 'shrink-0')}>
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={setSearchInput}
              value={search}
              placeholder={searchPlaceholder}
              maxLength={searchMaxLength}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation()
                moveFocus(event, 'input')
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
                  rememberedSearch.current = null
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
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-primary bg-background text-primary hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-50',
                sheet && 'h-11 w-11',
              )}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                startCreate()
              }}
            >
              <Plus className="h-4 w-4" />
              <span className="sr-only">{resolvedCreateLabel ?? 'Crear nuevo'}</span>
            </button>
          ) : null}
        </div>
        {renderSearchAddon?.(search) ?? null}
      </div>
    )

    const clearOption = clearOptionLabel ? (
      <button
        type="button"
        className={cn(
          'flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent',
          sheet && 'min-h-[52px]',
          !value && 'bg-accent/60',
        )}
        onClick={(event) => {
          announceChange(event.currentTarget)
          rememberedSearch.current = null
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
    ) : null

    const options = (
      <>
        {filteredItems.length ? (
          filteredItems.map((item) => {
            const itemId = getItemId(item)
            const isSelected = itemId === value
            return (
              <button
                key={itemId}
                type="button"
                data-entity-item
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
                  rememberedSearch.current = null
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
          <div className="px-2 py-4 text-sm text-muted-foreground">{loading ? 'Buscando…' : emptyLabel}</div>
        )}
        {listFooter ? <div className="px-2 py-2 text-xs text-muted-foreground">{listFooter}</div> : null}
      </>
    )

    const listBlock = sheet ? (
      // La lista llena el hueco hasta el teclado; `maxVisibleItems` no aplica.
      <div
        ref={listRef}
        onKeyDown={(event) => moveFocus(event, 'item')}
        className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-1 [-webkit-overflow-scrolling:touch]"
      >
        {clearOption}
        {options}
      </div>
    ) : (
      <div className="p-1">
        {clearOption}
        <div
          ref={listRef}
          onKeyDown={(event) => moveFocus(event, 'item')}
          className="touch-pan-y overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
          style={{ maxHeight: `${maxListHeight}px` }}
        >
          {options}
        </div>
      </div>
    )

    const createBlock =
      onCreateNew && !inlineCreate
        ? section(
            <div className="p-2">
              <Button
                type="button"
                variant="ghost"
                className={cn('w-full justify-start text-primary', sheet ? 'h-11' : 'h-9')}
                disabled={createDisabled}
                onClick={startCreate}
              >
                <Plus className="mr-2 h-4 w-4" />
                {resolvedCreateLabel ?? 'Crear nuevo'}
              </Button>
            </div>,
          )
        : null
    const pendingBlock =
      pendingId && renderPendingContent ? section(<div className="p-3">{renderPendingContent(pendingId)}</div>) : null
    const temporaryBlock = renderTemporaryContent
      ? section(<div className="p-3">{renderTemporaryContent()}</div>)
      : null
    const hasFooter = Boolean(createBlock || pendingBlock || temporaryBlock)

    return (
      <>
        {searchBlock}
        {listBlock}
        {sheet ? (
          hasFooter ? (
            // Pie fijo con tope: lo que traiga no se come la lista.
            <div className="max-h-[40%] shrink-0 overflow-y-auto overscroll-contain">
              {createBlock}
              {pendingBlock}
              {temporaryBlock}
            </div>
          ) : null
        ) : (
          <>
            {createBlock}
            {pendingBlock}
            {temporaryBlock}
          </>
        )}
      </>
    )
  }

  const triggerButton = (
    <Button
      ref={triggerRef}
      type="button"
      variant="outline"
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={ariaDescribedBy}
      onPointerDown={focusProxy}
      {...(touch
        ? { 'aria-haspopup': 'dialog' as const, 'aria-expanded': open, onClick: () => handleOpenChange(true) }
        : {})}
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
  )

  return (
    <div className="space-y-2">
      {autoFocusSearch ? (
        <input
          ref={proxyInputRef}
          aria-hidden="true"
          tabIndex={-1}
          readOnly
          className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
          style={{ fontSize: 16 }}
        />
      ) : null}
      {label ? <p className="text-sm font-medium">{label}</p> : null}

      {touch ? (
        <>
          {triggerButton}
          <EntityPickerSheet
            open={open}
            onOpenChange={handleOpenChange}
            title={label ?? placeholder}
            autoFocusSearch={autoFocusSearch}
            searchInputRef={searchInputRef}
            returnFocusRef={triggerRef}
          >
            {renderBody('sheet')}
          </EntityPickerSheet>
        </>
      ) : (
        <DropdownMenu open={open} onOpenChange={handleOpenChange} modal={false}>
          <DropdownMenuTrigger asChild>{triggerButton}</DropdownMenuTrigger>

          <DropdownMenuContent
            ref={contentRef}
            side={lockedSide}
            avoidCollisions={!sideLocked}
            align="start"
            onFocus={(event) => {
              // Radix enfoca el propio menú al abrirlo: el foco vuelve al buscador en el acto, sin esperas
              // (en iOS un `focus()` diferido no abriría el teclado).
              if (autoFocusSearch && event.target === event.currentTarget) {
                searchInputRef.current?.focus({ preventScroll: true })
              }
            }}
            // Dentro de un modal, su bloqueo de scroll (react-remove-scroll en el overlay de Radix) no
            // reconoce esta lista, que vive en un portal, y le cancelaría la rueda y el arrastre. Que no
            // le lleguen: la lista hace scroll y el fondo sigue bloqueado (T-0085).
            onWheel={(event) => event.stopPropagation()}
            onTouchMove={(event) => event.stopPropagation()}
            className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[240px] p-0"
          >
            {renderBody('dropdown')}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
