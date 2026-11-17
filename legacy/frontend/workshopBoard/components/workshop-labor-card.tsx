import { useEffect, useState } from 'react'
import {
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  CirclePause,
  Clock3,
  MoreVertical,
  PackageCheck,
  Play,
  RotateCcw,
  Square,
  TriangleAlert,
  UserRoundCog,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { UserRole } from '@/features/auth/model/types'
import {
  EXECUTION_LABELS,
  KIT_LABELS,
  PRIORITY_LABELS,
  formatDuration,
  mechanicName,
  vehicleName,
} from '@/features/workshopBoard/model/display'
import type {
  StagingKitStatus,
  WorkshopLabor,
  WorkshopMechanic,
} from '@/features/workshopBoard/model/types'
import { cn } from '@/lib/utils'

type Props = {
  labor: WorkshopLabor
  compact?: boolean
  tv?: boolean
  isNext?: boolean
  userId?: string
  userRole?: UserRole
  mechanics?: WorkshopMechanic[]
  canManage?: boolean
  busy?: boolean
  onAction?: (action: 'start' | 'stop' | 'complete' | 'reopen') => void
  onMove?: (targetMechanicId: string | null, position?: 'first' | 'up' | 'down' | 'last') => void
  onAssignStaging?: () => void
  onKitStatus?: (status: StagingKitStatus) => void
  onMarkReviewed?: () => void
  onReleaseStaging?: () => void
  onPickupNote?: () => void
}

const statusStyles: Record<string, string> = {
  IN_PROGRESS: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  PAUSED: 'border-amber-200 bg-amber-50 text-amber-800',
  BLOCKED: 'border-rose-200 bg-rose-50 text-rose-800',
  PENDING: 'border-slate-200 bg-slate-50 text-slate-700',
  DONE: 'border-blue-200 bg-blue-50 text-blue-800',
  CANCELLED: 'border-slate-200 bg-slate-100 text-slate-500',
}

const statusDots: Record<string, string> = {
  IN_PROGRESS: 'bg-emerald-500',
  PAUSED: 'bg-amber-500',
  BLOCKED: 'bg-rose-500',
  PENDING: 'bg-slate-400',
  DONE: 'bg-blue-500',
  CANCELLED: 'bg-slate-400',
}

export function WorkshopLaborCard({
  labor,
  compact = false,
  tv = false,
  isNext = false,
  userId,
  userRole,
  mechanics = [],
  canManage = false,
  busy = false,
  onAction,
  onMove,
  onAssignStaging,
  onKitStatus,
  onMarkReviewed,
  onReleaseStaging,
  onPickupNote,
}: Props) {
  const [clockTick, setClockTick] = useState(() => Date.now())
  const canAct = canManage || (userRole === 'MECHANIC' && labor.mechanicId === userId)
  const isRunning = labor.executionStatus === 'IN_PROGRESS'
  const isDone = labor.executionStatus === 'DONE'
  const progress = labor.workOrder.progress
  const elapsedMinutes = getElapsedMinutes(labor, clockTick)

  useEffect(() => {
    if (!labor.activeTimeEntry) return
    const interval = window.setInterval(() => setClockTick(Date.now()), 30_000)
    return () => window.clearInterval(interval)
  }, [labor.activeTimeEntry])

  return (
    <article
      className={cn(
        'group rounded-surface border bg-card shadow-card',
        compact ? 'p-2.5' : 'p-3',
        labor.isOverdue && !isDone && 'border-l-4 border-l-amber-500',
        labor.isBlocked && 'border-rose-200 bg-rose-50/30',
        isNext && !isRunning && 'ring-2 ring-blue-500/30',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn('h-2 w-2 rounded-full', statusDots[labor.executionStatus])} />
            <span className="font-mono text-sm font-bold tracking-wide">
              {labor.workOrder.plate || 'SIN MATRÍCULA'}
            </span>
            <span className="text-[11px] text-muted-foreground">{labor.workOrder.internalNumber}</span>
            {isNext && !isRunning ? <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">Siguiente</span> : null}
          </div>
          <p className="truncate text-xs text-muted-foreground">{vehicleName(labor)}</p>
        </div>

        {!tv && hasMenuActions({ canAct, canManage, isDone, onMove, onAssignStaging, onPickupNote }) ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="icon" variant="ghost" className="-mr-1 -mt-1" aria-label="Acciones de la operación">
                <MoreVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {canAct && !isDone ? (
                <>
                  {isRunning ? (
                    <DropdownMenuItem disabled={busy} onSelect={() => onAction?.('stop')}>
                      <Square className="mr-2" /> Parar trabajo
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem disabled={busy || labor.isBlocked} onSelect={() => onAction?.('start')}>
                      <Play className="mr-2" /> Iniciar trabajo
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem disabled={busy || labor.isBlocked} onSelect={() => onAction?.('complete')}>
                    <Check className="mr-2" /> Finalizar operación
                  </DropdownMenuItem>
                </>
              ) : null}
              {canManage && isDone ? (
                <DropdownMenuItem disabled={busy} onSelect={() => onAction?.('reopen')}>
                  <RotateCcw className="mr-2" /> Reabrir operación
                </DropdownMenuItem>
              ) : null}

              {canManage && onMove && !isDone ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => onMove(labor.mechanicId, 'up')}>
                    <ChevronUp className="mr-2" /> Subir en la cola
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onMove(labor.mechanicId, 'down')}>
                    <ChevronDown className="mr-2" /> Bajar en la cola
                  </DropdownMenuItem>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <UserRoundCog className="mr-2" /> Asignar a
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                      {mechanics.map((mechanic) => (
                        <DropdownMenuItem key={mechanic.id} onSelect={() => onMove(mechanic.id, 'last')}>
                          {mechanicName(mechanic)}
                        </DropdownMenuItem>
                      ))}
                      {!labor.isOverdue ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => onMove(null)}>Dejar sin planificar</DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                </>
              ) : null}

              {(onAssignStaging || labor.staging) ? <DropdownMenuSeparator /> : null}
              {canManage && !labor.staging && onAssignStaging ? (
                <DropdownMenuItem onSelect={onAssignStaging}>
                  <Box className="mr-2" /> Asignar hueco
                </DropdownMenuItem>
              ) : null}
              {canManage && labor.staging ? (
                <>
                  <DropdownMenuLabel>Estado del kit</DropdownMenuLabel>
                  {(['PENDING', 'PARTIAL', 'READY'] as StagingKitStatus[]).map((status) => (
                    <DropdownMenuItem key={status} disabled={busy || labor.staging?.kitStatus === status} onSelect={() => onKitStatus?.(status)}>
                      {KIT_LABELS[status]}
                    </DropdownMenuItem>
                  ))}
                  {labor.staging.needsReview ? (
                    <DropdownMenuItem disabled={busy} onSelect={onMarkReviewed}>
                      <PackageCheck className="mr-2" /> Marcar revisado
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem disabled={busy} className="text-destructive" onSelect={onReleaseStaging}>
                    Liberar hueco
                  </DropdownMenuItem>
                </>
              ) : null}
              {labor.staging && canAct && onPickupNote ? (
                <DropdownMenuItem disabled={busy} onSelect={onPickupNote}>
                  Anotar recogida
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      <div className={cn('mt-2', compact ? 'space-y-1.5' : 'space-y-2')}>
        <div className="flex items-start justify-between gap-2">
          <p className={cn('min-w-0 flex-1 font-semibold leading-snug', compact || tv ? 'text-sm' : 'text-[15px]')}>
            {labor.name}
          </p>
          <Badge variant="outline" className={cn('shrink-0 px-1.5 py-0 text-[10px]', statusStyles[labor.executionStatus])}>
            {EXECUTION_LABELS[labor.executionStatus]}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            {isRunning ? <Clock3 className="h-3 w-3 text-emerald-600" /> : <CirclePause className="h-3 w-3" />}
            {isRunning ? `${elapsedMinutes} min en curso` : formatDuration(labor.estimatedMinutes)}
          </span>
          <span>{progress.completed}/{progress.total} trabajos</span>
          {labor.isOverdue ? <span className="font-medium text-amber-700">Atrasado</span> : null}
          {labor.workOrder.priority === 'HIGH' || labor.workOrder.priority === 'URGENT' ? (
            <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
              <TriangleAlert className="h-3 w-3" /> {PRIORITY_LABELS[labor.workOrder.priority]}
            </span>
          ) : null}
        </div>

        {labor.staging ? (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono font-bold text-white">
              {labor.staging.stagingSlot.code}
            </span>
            <span className={cn('font-medium', labor.staging.kitStatus === 'READY' ? 'text-emerald-700' : 'text-amber-700')}>
              {KIT_LABELS[labor.staging.kitStatus]}
            </span>
            {labor.staging.needsReview ? <span className="font-semibold text-rose-700">Revisar recepción</span> : null}
          </div>
        ) : null}

        {labor.parts.length ? (
          <div className="border-t pt-1.5 text-[11px] text-muted-foreground">
            {labor.parts.map((part) => (
              <p key={part.id} className="truncate">
                {part.quantity}× {part.nameSnapshot}{part.referenceSnapshot ? ` · ${part.referenceSnapshot}` : ''}
              </p>
            ))}
            {labor.remainingParts ? <p className="font-medium">+{labor.remainingParts} recambios</p> : null}
          </div>
        ) : null}
      </div>
    </article>
  )
}

function getElapsedMinutes(labor: WorkshopLabor, now = Date.now()) {
  if (!labor.activeTimeEntry) return 0
  return Math.max(0, Math.floor((now - new Date(labor.activeTimeEntry.startedAt).getTime()) / 60_000))
}

function hasMenuActions(args: {
  canAct: boolean
  canManage: boolean
  isDone: boolean
  onMove?: Props['onMove']
  onAssignStaging?: Props['onAssignStaging']
  onPickupNote?: Props['onPickupNote']
}) {
  return args.canAct || args.canManage || Boolean(args.onMove || args.onAssignStaging || args.onPickupNote)
}
