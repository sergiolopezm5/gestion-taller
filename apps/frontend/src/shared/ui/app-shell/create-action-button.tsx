import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Menu, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { UserRole } from '@/features/auth/model/types'
import { getRouteMeta } from '@/shared/config/app-route-meta'
import {
  CREATE_ACTIONS,
  GLOBAL_CREATE_ACTIONS,
  canUseCreateIntent,
  type CreateActionRequest,
} from '@/shared/config/create-actions'
import { useRegisteredMobileCreateActions } from '@/shared/ui/app-shell/mobile-create-actions'
import { cn } from '@/lib/utils'

/**
 * Botón «+» de crear (móvil): una acción la abre directa; varias, en menú. Las acciones salen de
 * lo que registra la página, la `createIntent` de la ruta o `GLOBAL_CREATE_ACTIONS`.
 * Si no hay ninguna: con `onOpenMenu` abre el menú de navegación; sin él, no se pinta.
 */
export function CreateActionButton({
  userRole,
  onOpenMenu,
  className,
  menuSide = 'top',
}: {
  userRole?: UserRole
  onOpenMenu?: () => void
  className?: string
  menuSide?: 'top' | 'bottom'
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const registeredActions = useRegisteredMobileCreateActions()

  const createActions = useMemo(() => {
    const routeIntent = getRouteMeta(location.pathname).createIntent
    const candidates: CreateActionRequest[] =
      registeredActions ?? (routeIntent ? [{ intent: routeIntent }] : GLOBAL_CREATE_ACTIONS)
    return candidates.filter((action) => canUseCreateIntent(action.intent, userRole))
  }, [location.pathname, registeredActions, userRole])

  const openCreateAction = (action: CreateActionRequest) => {
    const definition = CREATE_ACTIONS[action.intent]
    const params =
      definition.path === location.pathname ? new URLSearchParams(location.search) : new URLSearchParams()
    params.set('create', action.intent)
    Object.entries(action.prefill ?? {}).forEach(([key, value]) => params.set(key, value))
    navigate(`${definition.path}?${params.toString()}`)
  }

  if (createActions.length === 0 && !onOpenMenu) return null

  const button = (
    <Button
      type="button"
      size="icon"
      onClick={() => {
        if (createActions.length === 1) openCreateAction(createActions[0])
        else if (createActions.length === 0) onOpenMenu?.()
      }}
      className={cn('shrink-0 bg-cta text-cta-foreground shadow-card transition-transform hover:bg-cta-hover active:scale-95', className)}
      aria-label={
        createActions.length === 1
          ? CREATE_ACTIONS[createActions[0].intent].label
          : createActions.length === 0
            ? 'Abrir menú'
            : 'Abrir acciones de creación'
      }
    >
      {createActions.length === 0 ? <Menu className="h-5 w-5" /> : <Plus className="h-6 w-6" />}
    </Button>
  )

  if (createActions.length <= 1) return button

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      <DropdownMenuContent side={menuSide} align="end" className="mb-2 w-56">
        {createActions.map((action) => {
          const definition = CREATE_ACTIONS[action.intent]
          const Icon = definition.icon
          return (
            <DropdownMenuItem
              key={`${action.intent}-${JSON.stringify(action.prefill ?? {})}`}
              onSelect={() => openCreateAction(action)}
            >
              <Icon className="mr-2 h-4 w-4" />
              {definition.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
