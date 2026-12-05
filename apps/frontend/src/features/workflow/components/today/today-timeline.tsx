import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useDndMonitor, useDraggable, useDroppable, type DragEndEvent, type DragMoveEvent } from '@dnd-kit/core'
import { Car, Timer, Warehouse } from 'lucide-react'
import { dragMinutes, type OrganizerDragItem } from '@/features/workflow/model/organizer-types'
import type { ShopDay, ShopDaySlot } from '@/features/workflow/model/shop-day-types'
import { isAwaitingArrival } from '@/features/schedule/lib/agenda-items'
import { formatClock, formatDurationShort } from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'

const LABEL_WIDTH = 176
const ROW_UNIT = 58
/** Alto mínimo de la fila "Taller" (su etiqueta tiene más líneas). */
const SHOP_ROW_MIN = 92
const MIN_PX_PER_MIN = 1.3
/** Fila "Taller": todo el trabajo del día. Soltar aquí = sin mecánico (ni elevador). */
const SHOP_ROW = '__shop__'

type Span = { start: number; end: number }

type Row = {
  id: string
  name: string
  color: string | null
  availableMinutes: number
  bookedMinutes: number
  working: Span[]
}

type DropPreview = { rowId: string; start: number; minutes: number }

function floorHour(ms: number) {
  const d = new Date(ms)
  d.setMinutes(0, 0, 0)
  return d.getTime()
}

function ceilHour(ms: number) {
  const d = new Date(ms)
  if (d.getMinutes() || d.getSeconds() || d.getMilliseconds()) {
    d.setHours(d.getHours() + 1, 0, 0, 0)
  }
  return d.getTime()
}

function toSpans(list: Array<{ start: string; end: string }>): Span[] {
  return list.map((w) => ({ start: new Date(w.start).getTime(), end: new Date(w.end).getTime() }))
}

function hoursText(spans: Span[]) {
  return spans.map((w) => `${formatClock(new Date(w.start))}–${formatClock(new Date(w.end))}`).join(' · ')
}

/** Reparte los bloques que se solapan en sub-filas (a partir de `offset`). */
function stack(slots: ShopDaySlot[], offset = 0) {
  const sorted = [...slots].sort((a, b) => new Date(a.startAt!).getTime() - new Date(b.startAt!).getTime())
  const ends: number[] = []
  const placement = new Map<string, number>()
  for (const slot of sorted) {
    const start = new Date(slot.startAt!).getTime()
    let lane = ends.findIndex((end) => end <= start)
    if (lane === -1) {
      lane = ends.length
      ends.push(0)
    }
    ends[lane] = new Date(slot.endAt!).getTime()
    placement.set(slot.id, offset + lane)
  }
  return { placement, depth: ends.length }
}

function slotTone(slot: ShopDaySlot) {
  if (isAwaitingArrival(slot)) return 'border border-dashed border-primary/70 border-l-4 border-l-primary bg-card'
  if (slot.status === 'IN_PROGRESS') return 'border border-success/30 border-l-4 border-l-success bg-success/15'
  if (slot.status === 'DONE') return 'border border-border border-l-4 border-l-muted-foreground bg-muted text-muted-foreground'
  if (slot.workOrder?.status === 'WAITING_PARTS' || slot.workOrder?.status === 'PENDING_APPROVAL') {
    return 'border border-warning/30 border-l-4 border-l-warning bg-warning/10'
  }
  return 'border border-info/25 border-l-4 border-l-info bg-info/10'
}

const BLOCK_CLASS =
  'absolute overflow-hidden rounded-md px-1.5 py-1 text-left text-xs shadow-control transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

function BlockContent({ slot, footer }: { slot: ShopDaySlot; footer: string }) {
  return (
    <>
      <span className="flex items-center gap-1">
        {slot.status === 'IN_PROGRESS' ? <Timer className="h-3 w-3 shrink-0 text-success" aria-hidden="true" /> : null}
        {isAwaitingArrival(slot) ? <Car className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" /> : null}
        <span className="truncate font-mono text-[12px] font-bold">{slot.vehicle.plate ?? 'Sin matrícula'}</span>
      </span>
      <span className="block truncate text-[11px] leading-tight">{slot.label}</span>
      <span className="block truncate text-[10px] text-muted-foreground">{footer}</span>
    </>
  )
}

function slotTimes(slot: ShopDaySlot) {
  return `${formatClock(slot.startAt!)}–${formatClock(slot.endAt!)}`
}

/** Bloque de una visita en su fila (se arrastra si se puede planificar). */
function SlotBlock({
  slot,
  left,
  width,
  top,
  canDrag,
  onClick,
}: {
  slot: ShopDaySlot
  left: number
  width: number
  top: number
  canDrag: boolean
  onClick: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `slot:${slot.id}`,
    data: { slot },
    disabled: !canDrag,
  })
  const urgent = slot.workOrder?.priority === 'URGENT' || slot.workOrder?.priority === 'HIGH'
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={onClick}
      className={cn(
        BLOCK_CLASS,
        slotTone(slot),
        urgent && 'ring-1 ring-destructive/50',
        canDrag && 'cursor-grab touch-manipulation active:cursor-grabbing',
        isDragging && 'z-20 opacity-90 shadow-lg',
      )}
      style={{
        left,
        width: Math.max(width, 28),
        top: top + 3,
        height: ROW_UNIT - 6,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
      }}
      title={`${slot.vehicle.plate ?? ''} · ${slot.label} · ${slotTimes(slot)}`}
    >
      <BlockContent
        slot={slot}
        footer={`${slotTimes(slot)}${slot.bay ? ` · ${slot.bay.name}` : slot.requiresBay ? ' · elevador' : ''}`}
      />
    </button>
  )
}

/** En la fila "Taller": reflejo de una visita que ya está en la fila de su mecánico (o elevador). */
function AssignedReflection({
  slot,
  left,
  width,
  top,
  resource,
  onClick,
}: {
  slot: ShopDaySlot
  left: number
  width: number
  top: number
  resource: { name: string; color: string | null }
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(BLOCK_CLASS, 'border border-l-4 border-border bg-muted/70 text-muted-foreground shadow-none hover:bg-muted')}
      style={{
        left,
        width: Math.max(width, 28),
        top: top + 3,
        height: ROW_UNIT - 6,
        borderLeftColor: resource.color ?? 'hsl(var(--muted-foreground))',
      }}
      title={`${slot.vehicle.plate ?? ''} · ${slot.label} · ${resource.name} · ${slotTimes(slot)}`}
    >
      <BlockContent slot={slot} footer={`${resource.name} · ${slotTimes(slot)}`} />
    </button>
  )
}

function DroppableRow({
  id,
  height,
  width,
  trackRef,
  children,
}: {
  id: string
  height: number
  /** Ancho de la pista: sus hijos son absolutos y, sin él, la fila no tendría área donde soltar. */
  width: number
  trackRef: (node: HTMLDivElement | null) => void
  children: React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `row:${id}`, data: { rowId: id } })
  return (
    <div
      ref={(node) => {
        setNodeRef(node)
        trackRef(node)
      }}
      className={cn('relative shrink-0 border-b', isOver && 'bg-primary/5')}
      style={{ height, width }}
    >
      {children}
    </div>
  )
}

const LEGEND = [
  { label: 'Por llegar', className: 'border border-dashed border-primary/70 border-l-[3px] border-l-primary bg-card' },
  { label: 'Planificado', className: 'border border-info/25 border-l-[3px] border-l-info bg-info/10' },
  { label: 'Trabajando', className: 'border border-success/30 border-l-[3px] border-l-success bg-success/15' },
  { label: 'Parado', className: 'border border-warning/30 border-l-[3px] border-l-warning bg-warning/10' },
  { label: 'Terminado', className: 'border border-border border-l-[3px] border-l-muted-foreground bg-muted' },
]

/** Qué significa cada color de la línea de tiempo. */
export function TimelineLegend({ showAssigned = false, className }: { showAssigned?: boolean; className?: string }) {
  const items = showAssigned
    ? [...LEGEND, { label: 'Ya asignado (en Taller)', className: 'border border-border border-l-[3px] border-l-muted-foreground/60 bg-muted/70' }]
    : LEGEND
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground', className)}>
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <span className={cn('h-3 w-4 rounded-sm', item.className)} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

function LoadLine({ booked, available, dayOnly = 0 }: { booked: number; available: number; dayOnly?: number }) {
  const load = available > 0 ? Math.round((booked / available) * 100) : booked > 0 ? 100 : 0
  return (
    <>
      <p className={cn('text-[11px] tabular-nums', load > 100 ? 'text-destructive' : 'text-muted-foreground')}>
        {formatDurationShort(booked)} / {formatDurationShort(available)}
        {dayOnly > 0 ? ` · ${formatDurationShort(dayOnly)} sin hora` : ''}
      </p>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
        <div
          className={cn('h-full', load > 100 ? 'bg-destructive' : load >= 80 ? 'bg-warning' : 'bg-success')}
          style={{ width: `${Math.min(100, load)}%` }}
        />
      </div>
    </>
  )
}

/** Coordenada X del puntero en el evento que inició el arrastre (ratón o dedo). */
function startClientX(event: Event | null) {
  if (!event) return null
  if (typeof TouchEvent !== 'undefined' && event instanceof TouchEvent) {
    const touch = event.touches[0] ?? event.changedTouches[0]
    return touch ? touch.clientX : null
  }
  return 'clientX' in event ? (event as MouseEvent).clientX : null
}

/**
 * Plan del día: arriba la fila "Taller" con todo el trabajo (lo sin asignar,
 * arrastrable; lo asignado, como reflejo con el color de su mecánico) y debajo
 * una fila por mecánico (o elevador) con su horario. Arrastrar mueve la hora o
 * asigna; también se sueltan aquí las visitas de "Por organizar".
 * Necesita un DndContext alrededor (lo pone el Plan).
 */
export function TodayTimeline({
  day,
  canPlan,
  onSlotClick,
  onMoveSlot,
  onDropOrganizer,
}: {
  day: ShopDay
  canPlan: boolean
  onSlotClick: (slot: ShopDaySlot) => void
  onMoveSlot: (slot: ShopDaySlot, startAt: Date, laneId: string | null) => void
  onDropOrganizer: (item: OrganizerDragItem, startAt: Date, laneId: string | null) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const trackRefs = useRef(new Map<string, HTMLDivElement>())
  const [width, setWidth] = useState(900)
  const [now, setNow] = useState(() => Date.now())
  const [preview, setPreview] = useState<DropPreview | null>(null)
  const justDragged = useRef(false)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const winStart = floorHour(new Date(day.window.start).getTime())
  const winEnd = Math.max(ceilHour(new Date(day.window.end).getTime()), winStart + 8 * 3600_000)
  const totalMin = (winEnd - winStart) / 60_000
  const ppm = Math.max(MIN_PX_PER_MIN, (width - LABEL_WIDTH - 8) / totalMin)
  const trackWidth = totalMin * ppm
  const x = (ms: number) => ((ms - winStart) / 60_000) * ppm
  const snapMinutes = Math.max(5, day.slotMinutes)
  const hasResources = day.rowsKind !== 'NONE' && day.lanes.length > 0
  const resourceWord = day.rowsKind === 'BAY' ? 'elevador' : 'mecánico'

  const resourceRows: Row[] = useMemo(
    () =>
      day.lanes.map((lane) => ({
        id: lane.id,
        name: lane.name,
        color: lane.color,
        availableMinutes: lane.availableMinutes,
        bookedMinutes: lane.bookedMinutes,
        working: toSpans(lane.working),
      })),
    [day],
  )
  const laneById = useMemo(() => new Map(resourceRows.map((row) => [row.id, row])), [resourceRows])

  // Visitas con hora: las sin asignar son de "Taller"; las asignadas, de su fila (y se reflejan en "Taller").
  const { unassigned, assigned, byLane } = useMemo(() => {
    const out = { unassigned: [] as ShopDaySlot[], assigned: [] as ShopDaySlot[], byLane: new Map<string, ShopDaySlot[]>() }
    for (const slot of day.slots) {
      if (!slot.startAt || !slot.endAt) continue
      if (slot.laneId && laneById.has(slot.laneId)) {
        out.assigned.push(slot)
        out.byLane.set(slot.laneId, [...(out.byLane.get(slot.laneId) ?? []), slot])
      } else {
        out.unassigned.push(slot)
      }
    }
    return out
  }, [day, laneById])

  const hours = useMemo(() => {
    const out: number[] = []
    for (let t = winStart; t <= winEnd; t += 3600_000) out.push(t)
    return out
  }, [winStart, winEnd])

  /** Fila y hora donde caería lo que se arrastra (o null si no está sobre una fila). */
  function dropTarget(event: DragMoveEvent | DragEndEvent): DropPreview | null {
    const rowId = event.over?.data.current?.rowId as string | undefined
    if (!rowId) return null
    const slot = event.active.data.current?.slot as ShopDaySlot | undefined
    const organizer = event.active.data.current?.organizer as OrganizerDragItem | undefined
    if (slot?.startAt && slot.endAt) {
      const deltaMin = Math.round(event.delta.x / ppm / snapMinutes) * snapMinutes
      const start = new Date(slot.startAt).getTime() + deltaMin * 60_000
      return { rowId, start, minutes: (new Date(slot.endAt).getTime() - new Date(slot.startAt).getTime()) / 60_000 }
    }
    if (organizer) {
      const track = trackRefs.current.get(rowId)
      const originX = startClientX(event.activatorEvent)
      if (!track || originX === null) return null
      // Sin tiempo todavía: se pregunta al soltar; mientras, el hueco de 1 h.
      const minutes = dragMinutes(organizer) ?? 60
      const offsetMin = (originX + event.delta.x - track.getBoundingClientRect().left) / ppm
      const snapped = Math.round(offsetMin / snapMinutes) * snapMinutes
      const clamped = Math.min(Math.max(0, snapped), Math.max(0, totalMin - snapMinutes))
      return { rowId, start: winStart + clamped * 60_000, minutes }
    }
    return null
  }

  useDndMonitor({
    onDragMove(event) {
      const next = dropTarget(event)
      setPreview((current) =>
        current?.rowId === next?.rowId && current?.start === next?.start && current?.minutes === next?.minutes ? current : next,
      )
    },
    onDragCancel() {
      setPreview(null)
    },
    onDragEnd(event) {
      setPreview(null)
      justDragged.current = true
      window.setTimeout(() => {
        justDragged.current = false
      }, 150)
      const target = dropTarget(event)
      if (!target) return
      const laneId = target.rowId === SHOP_ROW ? null : target.rowId
      const slot = event.active.data.current?.slot as ShopDaySlot | undefined
      const organizer = event.active.data.current?.organizer as OrganizerDragItem | undefined
      if (slot?.startAt) {
        const currentRow = slot.laneId && laneById.has(slot.laneId) ? slot.laneId : SHOP_ROW
        if (target.start === new Date(slot.startAt).getTime() && target.rowId === currentRow) return
        onMoveSlot(slot, new Date(target.start), laneId)
      } else if (organizer) {
        onDropOrganizer(organizer, new Date(target.start), laneId)
      }
    },
  })

  const showNow = day.isToday && now >= winStart && now <= winEnd
  const shopHours = toSpans(day.shopHours ?? [])

  function renderTrack(rowId: string, height: number, working: Span[], content: React.ReactNode) {
    const absences = day.absences.filter((a) =>
      rowId === SHOP_ROW ? a.isClosure && !a.laneId : a.laneId === rowId || (a.isClosure && !a.laneId),
    )
    return (
      <DroppableRow
        id={rowId}
        height={height}
        width={trackWidth}
        trackRef={(node) => {
          if (node) trackRefs.current.set(rowId, node)
          else trackRefs.current.delete(rowId)
        }}
      >
        <div className="absolute inset-0 bg-muted/50" style={{ width: trackWidth }} aria-hidden="true">
          {working.map((w, index) => (
            <div key={index} className="absolute inset-y-0 bg-background" style={{ left: x(w.start), width: x(w.end) - x(w.start) }} />
          ))}
          {hours.map((t) => (
            <div key={t} className="absolute inset-y-0 border-l border-dashed border-border/70" style={{ left: x(t) }} />
          ))}
        </div>
        {absences.map((absence) => {
          const start = Math.max(new Date(absence.startAt).getTime(), winStart)
          const end = Math.min(new Date(absence.endAt).getTime(), winEnd)
          if (end <= start) return null
          return (
            <div
              key={absence.id}
              className="pointer-events-none absolute inset-y-1 flex items-center justify-center overflow-hidden rounded-md border border-dashed text-[11px] text-muted-foreground"
              style={{
                left: x(start),
                width: x(end) - x(start),
                backgroundImage:
                  'repeating-linear-gradient(135deg, hsl(var(--muted)), hsl(var(--muted)) 6px, transparent 6px, transparent 12px)',
              }}
            >
              <span className="truncate px-1">{absence.title}</span>
            </div>
          )
        })}
        {content}
        {preview?.rowId === rowId ? (
          <div
            className="pointer-events-none absolute inset-y-1 z-[15] flex items-start rounded-md border-2 border-dashed border-primary bg-primary/10 px-1.5 py-1"
            style={{ left: x(preview.start), width: Math.max(28, preview.minutes * ppm) }}
            aria-hidden="true"
          >
            <span className="rounded bg-primary px-1 text-[11px] font-semibold tabular-nums text-primary-foreground">
              {formatClock(new Date(preview.start))}–{formatClock(new Date(preview.start + preview.minutes * 60_000))}
            </span>
          </div>
        ) : null}
      </DroppableRow>
    )
  }

  function renderSlot(slot: ShopDaySlot, top: number) {
    const start = new Date(slot.startAt!).getTime()
    const end = new Date(slot.endAt!).getTime()
    const segments = slot.segments && slot.segments.length > 1 ? slot.segments : []
    return (
      <Fragment key={slot.id}>
        <SlotBlock
          slot={slot}
          left={x(start)}
          width={x(end) - x(start)}
          top={top}
          canDrag={canPlan && slot.status === 'PLANNED'}
          onClick={() => {
            if (!justDragged.current) onSlotClick(slot)
          }}
        />
        {/* El descanso dentro de una visita partida no es trabajo: se tapa con rayado. */}
        {segments.slice(1).map((segment, index) => {
          const pauseStart = new Date(segments[index].end).getTime()
          const pauseEnd = new Date(segment.start).getTime()
          return (
            <div
              key={`${slot.id}-pause-${index}`}
              aria-hidden="true"
              title="Descanso"
              className="pointer-events-none absolute z-[3] rounded-sm bg-background"
              style={{
                left: x(pauseStart),
                width: x(pauseEnd) - x(pauseStart),
                top: top + 3,
                height: ROW_UNIT - 6,
                backgroundImage: 'repeating-linear-gradient(135deg, hsl(var(--muted-foreground) / 0.18) 0 4px, transparent 4px 8px)',
              }}
            />
          )
        })}
      </Fragment>
    )
  }

  // Fila "Taller": primero lo sin asignar (lo que hay que repartir) y debajo el reflejo de lo asignado.
  const shopStack = stack(unassigned)
  const reflectionStack = stack(assigned, shopStack.depth)
  const shopHeight = Math.max(SHOP_ROW_MIN, (shopStack.depth + reflectionStack.depth) * ROW_UNIT)
  const totalJobs = unassigned.length + assigned.length

  return (
    <div ref={containerRef} className="min-h-0 min-w-0 flex-1 overflow-auto">
      <div className="relative" style={{ width: LABEL_WIDTH + trackWidth, minWidth: '100%' }}>
        {/* Cabecera de horas */}
        <div className="sticky top-0 z-10 flex border-b bg-background/95 backdrop-blur">
          <div className="sticky left-0 z-10 shrink-0 border-r bg-background" style={{ width: LABEL_WIDTH }} />
          <div className="relative h-8" style={{ width: trackWidth }}>
            {hours.map((t) => (
              <span
                key={t}
                // La primera hora se alinea a la izquierda para que no quede cortada.
                className={cn(
                  'absolute top-2 text-[11px] tabular-nums text-muted-foreground',
                  t === winStart ? 'translate-x-1' : '-translate-x-1/2',
                )}
                style={{ left: x(t) }}
              >
                {formatClock(new Date(t))}
              </span>
            ))}
          </div>
        </div>

        {/* Taller: todo el trabajo del día */}
        <div className="flex">
          <div
            className="sticky left-0 z-[5] shrink-0 border-b border-r bg-background px-3 py-2"
            style={{ width: LABEL_WIDTH, height: shopHeight }}
            title={shopHours.length ? `Horario del taller: ${hoursText(shopHours)}` : 'Cerrado'}
          >
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Warehouse className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              Taller
            </p>
            <p className="text-[11px] leading-tight text-muted-foreground">
              {totalJobs === 0
                ? 'Sin trabajo'
                : !hasResources
                  ? `${totalJobs} trabajo${totalJobs === 1 ? '' : 's'}`
                  : unassigned.length === 0
                    ? `${totalJobs} trabajo${totalJobs === 1 ? '' : 's'} · todo asignado`
                    : `${totalJobs} trabajo${totalJobs === 1 ? '' : 's'} · ${unassigned.length} sin asignar`}
            </p>
            <div className="mt-1">
              <LoadLine booked={day.kpis.bookedMinutes} available={day.kpis.availableMinutes} dayOnly={day.kpis.dayOnlyMinutes} />
            </div>
            {canPlan && hasResources && unassigned.some((slot) => slot.status === 'PLANNED') ? (
              <p className="mt-1 text-[11px] leading-tight text-primary">Arrástralos a un {resourceWord}</p>
            ) : null}
          </div>
          {renderTrack(
            SHOP_ROW,
            shopHeight,
            shopHours,
            <>
              {unassigned.map((slot) => renderSlot(slot, (shopStack.placement.get(slot.id) ?? 0) * ROW_UNIT))}
              {assigned.map((slot) => {
                const lane = laneById.get(slot.laneId!)!
                const start = new Date(slot.startAt!).getTime()
                const end = new Date(slot.endAt!).getTime()
                return (
                  <AssignedReflection
                    key={`reflection-${slot.id}`}
                    slot={slot}
                    left={x(start)}
                    width={x(end) - x(start)}
                    top={(reflectionStack.placement.get(slot.id) ?? 0) * ROW_UNIT}
                    resource={{ name: lane.name, color: lane.color }}
                    onClick={() => onSlotClick(slot)}
                  />
                )
              })}
            </>,
          )}
        </div>

        {/* Una fila por mecánico (o elevador), con su horario */}
        {resourceRows.map((row) => {
          const rowSlots = byLane.get(row.id) ?? []
          const { placement, depth } = stack(rowSlots)
          const height = Math.max(1, depth) * ROW_UNIT
          const off = row.working.length === 0
          return (
            <div key={row.id} className="flex">
              <div
                className="sticky left-0 z-[5] shrink-0 border-b border-r bg-background px-3 py-2"
                style={{ width: LABEL_WIDTH, height }}
                title={off ? 'No trabaja este día' : `Horario: ${hoursText(row.working)}`}
              >
                <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                  {row.color ? <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} aria-hidden="true" /> : null}
                  <span className="truncate">{row.name}</span>
                </p>
                {off ? (
                  <p className="text-[11px] text-muted-foreground">No trabaja este día</p>
                ) : (
                  <LoadLine booked={row.bookedMinutes} available={row.availableMinutes} />
                )}
              </div>
              {renderTrack(row.id, height, row.working, rowSlots.map((slot) => renderSlot(slot, (placement.get(slot.id) ?? 0) * ROW_UNIT)))}
            </div>
          )
        })}

        {showNow ? (
          <div
            className="pointer-events-none absolute bottom-0 top-8 z-[6] w-0.5 bg-destructive"
            style={{ left: LABEL_WIDTH + x(now) }}
            aria-hidden="true"
          />
        ) : null}
      </div>
    </div>
  )
}
