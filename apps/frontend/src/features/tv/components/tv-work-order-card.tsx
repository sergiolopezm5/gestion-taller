import { useEffect, useState, type ReactNode } from 'react'
import { TvPlate } from '@/features/tv/components/tv-plate'
import { WORK_ORDER_STATUS_LABELS } from '@/features/workOrders/model/status'
import type { ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import {
  JOB_LINE_REM,
  cardParts,
  isBeforeToday,
  isFlagged,
  tvDayAndTime,
  tvWhen,
  type CardLine,
} from '@/features/tv/lib/tv-card'
import { deadlineTone, formatClock, formatCountdown, formatDurationShort } from '@/shared/lib/date-time'

/** Salida prometida; nada si la OT no tiene hora de salida. */
function due(vehicle: ShopDayVehicle, now: Date) {
  if (!vehicle.promisedAt) return null
  const tone = vehicle.isOverdue ? 'late' : (deadlineTone(vehicle.promisedAt, now) ?? 'ok')
  const minutes = Math.round((new Date(vehicle.promisedAt).getTime() - now.getTime()) / 60_000)
  const { day, time } = tvDayAndTime(vehicle.promisedAt, now)
  const label =
    tone === 'late'
      ? `Retraso ${formatDurationShort(Math.max(1, -minutes))}`
      : tone === 'soon'
        ? `Sale ${formatCountdown(vehicle.promisedAt, now)}`
        : day
          ? `Sale ${day}`
          : 'Sale'
  return { tone, label, time }
}

function statusBand(vehicle: ShopDayVehicle, now: Date): { tone: string; label: string; detail: string | null } {
  if (vehicle.status === 'WAITING_PARTS') {
    const parts = vehicle.pendingPurchaseLines
    return {
      tone: 'waiting',
      label: 'Esperando piezas',
      detail: vehicle.blockedReason || (parts ? `${parts} pendiente${parts === 1 ? '' : 's'}` : null),
    }
  }
  if (vehicle.status === 'PENDING_APPROVAL') {
    return { tone: 'waiting', label: 'Pendiente de aprobación', detail: vehicle.blockedReason }
  }
  if (vehicle.runningTimer) {
    return {
      tone: 'working',
      label: 'Trabajando',
      detail: `${vehicle.runningTimer.userName ?? 'alguien'} desde las ${formatClock(vehicle.runningTimer.since)}`,
    }
  }
  const planned = vehicle.plannedSlot
  // Una visita de un día anterior que no se hizo no es "planificado".
  const missed = planned && planned.status === 'PLANNED' && isBeforeToday(planned.startAt, now)
  if (vehicle.status === 'IN_PROGRESS') {
    return {
      tone: 'paused',
      label: 'En pausa',
      detail: planned && planned.status === 'PLANNED' && !missed ? `sigue ${tvWhen(planned.startAt, now)}` : null,
    }
  }
  if (missed) return { tone: 'neutral', label: 'Por replanificar', detail: `era ${tvWhen(planned.startAt, now)}` }
  if (planned) return { tone: 'neutral', label: `Planificado ${tvWhen(planned.startAt, now)}`, detail: planned.mechanicName }
  return { tone: 'neutral', label: WORK_ORDER_STATUS_LABELS[vehicle.status], detail: null }
}

/** Parte de la lista que se ve ahora: se reparten la pantalla a partes iguales. */
function useAlternatingPart(parts: number, screenMs: number) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (parts <= 1) return
    const id = window.setInterval(() => setTick((value) => value + 1), screenMs / parts)
    return () => window.clearInterval(id)
  }, [parts, screenMs])
  return parts > 1 ? tick % parts : 0
}

function LineRow({ line }: { line: CardLine }) {
  if (line.kind === 'empty') {
    return (
      <li className="tv-job" data-state="empty">
        <span className="tv-job__mark" aria-hidden="true" />
        <span className="tv-job__name">Sin trabajos pendientes</span>
      </li>
    )
  }
  if (line.kind === 'check') {
    const flags: ReactNode[] = []
    if (line.urgent) flags.push(<span key="u" data-tone="urgent">{line.urgent} urgente{line.urgent === 1 ? '' : 's'}</span>)
    if (line.attention) flags.push(<span key="a" data-tone="attention">{line.attention} a vigilar</span>)
    return (
      <li className="tv-job" data-state="check">
        <span className="tv-job__mark" aria-hidden="true" />
        <span className="tv-job__name">Inspección {line.name}</span>
        <span className="tv-job__side">
          {flags.length
            ? flags.map((flag, i) => (
                <span key={i}>
                  {i > 0 ? ' · ' : ''}
                  {flag}
                </span>
              ))
            : 'En curso'}
        </span>
      </li>
    )
  }
  return (
    <li className="tv-job" data-state={line.state}>
      <span className="tv-job__mark" aria-hidden="true" />
      <span className="tv-job__name">{line.name}</span>
      <span className="tv-job__side">
        {line.who ?? <em>sin asignar</em>}
        {line.when ? ` · ${line.when}` : ''}
      </span>
    </li>
  )
}

function JobList({
  vehicle,
  now,
  screenMs,
  slots,
  measure,
}: {
  vehicle: ShopDayVehicle
  now: Date
  screenMs: number
  slots: number
  measure?: string
}) {
  const parts = cardParts(vehicle, slots, now)
  const part = useAlternatingPart(parts.length, screenMs)
  const lines = parts[part] ?? []
  return (
    <div
      className="tv-jobs"
      style={{ ['--tv-job-h' as string]: `${JOB_LINE_REM}rem` }}
      data-measure={measure}
      data-inner={measure ? 'true' : undefined}
    >
      <ul key={`${part}/${parts.length}`} className="tv-jobs__list" data-animate={parts.length > 1 ? 'true' : undefined}>
        {lines.map((line) => (
          <LineRow key={line.key} line={line} />
        ))}
        {parts.length > 1 ? (
          <li className="tv-job" data-state="pager">
            <span className="tv-pager" aria-hidden="true">
              {parts.map((_, i) => (
                <i key={i} data-on={i === part ? 'true' : undefined} />
              ))}
            </span>
            <span className="tv-job__name">
              Trabajos {part + 1} de {parts.length}
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  )
}

/**
 * Tarjeta de una OT. Todas miden lo mismo y tienen las mismas zonas en el
 * mismo sitio: matrícula y salida, vehículo, estado, trabajos y estantería.
 */
export function TvWorkOrderCard({
  vehicle,
  now,
  screenMs,
  slots,
  measure,
}: {
  vehicle: ShopDayVehicle
  now: Date
  /** Lo que dura la pantalla: las partes de una lista larga se la reparten. */
  screenMs: number
  /** Líneas que caben en la zona de trabajos. */
  slots: number
  /** Solo en la tarjeta de muestra: marca la zona de trabajos para medirla. */
  measure?: string
}) {
  const dueInfo = due(vehicle, now)
  const band = statusBand(vehicle, now)
  const meta = [vehicle.vehicleLabel ? vehicle.internalNumber : null, vehicle.customerName].filter(Boolean)
  const urgent = isFlagged(vehicle)

  const extras: string[] = []
  if (vehicle.bays.length) extras.push(`Elevador ${vehicle.bays.join(', ')}`)
  if (vehicle.status !== 'WAITING_PARTS' && vehicle.pendingPurchaseLines > 0) {
    const n = vehicle.pendingPurchaseLines
    extras.push(`${n} pieza${n === 1 ? '' : 's'} pendiente${n === 1 ? '' : 's'}`)
  }

  return (
    <article className="tv-card">
      {urgent ? (
        <div className="tv-card__flag" data-level={vehicle.priority === 'URGENT' ? 'urgent' : 'high'}>
          {vehicle.priority === 'URGENT' ? 'Urgente' : 'Prioridad alta'}
        </div>
      ) : null}
      <header className="tv-card__head">
        <TvPlate plate={vehicle.plate} className="tv-card__plate" />
        {dueInfo ? (
          <div className="tv-card__due" data-tone={dueInfo.tone}>
            <span className="tv-card__due-label">{dueInfo.label}</span>
            <span className="tv-card__due-time">{dueInfo.time}</span>
          </div>
        ) : null}
      </header>
      <p className="tv-card__vehicle">
        <strong>{vehicle.vehicleLabel ?? vehicle.internalNumber}</strong>
        {meta.length ? ` · ${meta.join(' · ')}` : null}
      </p>
      <div className="tv-status" data-tone={band.tone}>
        {band.label}
        {band.detail ? <small> · {band.detail}</small> : null}
      </div>
      <JobList vehicle={vehicle} now={now} screenMs={screenMs} slots={slots} measure={measure} />
      <footer className="tv-card__foot">
        <span className="tv-shelf" data-empty={vehicle.shelf ? undefined : 'true'}>
          <small>Estantería</small>
          <strong data-long={(vehicle.shelf?.code.length ?? 0) > 18 ? 'true' : undefined}>{vehicle.shelf?.code ?? '—'}</strong>
        </span>
        {extras.length ? <span className="tv-card__extras">{extras.join(' · ')}</span> : null}
      </footer>
    </article>
  )
}
