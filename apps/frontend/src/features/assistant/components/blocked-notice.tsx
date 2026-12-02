import { Link } from 'react-router-dom'
import { Ban } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/model/auth-store'
import { isOperativeRole } from '@/features/auth/lib/permissions'
import { actionTypeLabel, isVehicleMissingReason } from '@/features/assistant/lib/draft-rules'
import type { DraftAction } from '@/features/assistant/model/types'

/**
 * Acción que el rol (o el taller) no puede aplicar: se explica el motivo y no hay botón.
 * Si falta dar de alta el vehículo, quien puede entrar en Vehículos tiene el enlace.
 */
export function BlockedNotice({ action, onNavigate }: { action: DraftAction; onNavigate?: () => void }) {
  const { user } = useAuth()
  const showVehicleLink = isVehicleMissingReason(action.blockedReason) && isOperativeRole(user?.role)

  return (
    <div className="flex gap-3 rounded-surface border bg-muted/40 p-3 text-sm">
      <Ban className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        <p className="font-medium">{actionTypeLabel(action.type)}</p>
        <p className="text-muted-foreground">{action.blockedReason ?? 'Esta acción no está disponible.'}</p>
        {showVehicleLink ? (
          <Button asChild variant="link" className="h-auto min-h-11 p-0 text-sm lg:min-h-0">
            <Link to="/vehicles" onClick={onNavigate}>
              Dar de alta el vehículo
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
