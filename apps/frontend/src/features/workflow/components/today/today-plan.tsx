import { useState } from 'react'
import { DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { snapCenterToCursor } from '@dnd-kit/modifiers'
import type { OrganizerCardHandlers } from '@/features/workflow/components/today/organizer-card'
import { ORGANIZER_DROP_ID, OrganizerColumns } from '@/features/workflow/components/today/organizer-columns'
import { TimelineLegend, TodayTimeline } from '@/features/workflow/components/today/today-timeline'
import { dragMinutes, type OrganizerDragItem } from '@/features/workflow/model/organizer-types'
import type { ShopDay, ShopDaySlot } from '@/features/workflow/model/shop-day-types'
import { formatDurationShort } from '@/shared/lib/date-time'

/** Ficha que sigue al puntero al arrastrar desde las columnas. */
function OrganizerDragPreview({ item }: { item: OrganizerDragItem }) {
  const minutes = dragMinutes(item)
  const label = item.job?.name ?? (item.action.kind === 'CREATE' ? item.action.label : (item.card.title ?? 'Trabajo'))
  return (
    <div className="w-52 cursor-grabbing rounded-md border border-l-4 border-info/40 border-l-info bg-card px-2 py-1.5 text-xs shadow-lg">
      <p className="truncate font-mono text-[12px] font-bold">{item.card.plate ?? 'Sin matrícula'}</p>
      <p className="truncate">
        {label} · {minutes != null ? formatDurationShort(minutes) : 'sin tiempo'}
      </p>
    </div>
  )
}

/**
 * "Plan": quién hace qué y cuándo. Fila "Taller" con todo el trabajo del día,
 * una fila por mecánico (o elevador) y, a la derecha, lo que falta por
 * organizar ("En el taller" y "Sin fecha"), que se arrastra a la línea de tiempo.
 */
export function TodayPlan({
  day,
  canPlan,
  onSlotClick,
  onMoveSlot,
  onDropOrganizer,
  onUnscheduleSlot,
  organizer,
}: {
  day: ShopDay
  canPlan: boolean
  onSlotClick: (slot: ShopDaySlot) => void
  onMoveSlot: (slot: ShopDaySlot, startAt: Date, laneId: string | null) => void
  onDropOrganizer: (item: OrganizerDragItem, startAt: Date, laneId: string | null) => void
  /** Bloque soltado sobre las columnas: queda sin fecha. */
  onUnscheduleSlot: (slot: ShopDaySlot) => void
  organizer: OrganizerCardHandlers
}) {
  // Ratón: se arrastra a partir de 6 px (un clic sigue siendo un clic). Dedo: pulsación larga, para poder desplazar.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )
  const [dragging, setDragging] = useState<OrganizerDragItem | null>(null)
  const hasResources = day.rowsKind !== 'NONE' && day.lanes.length > 0

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={(event) => setDragging((event.active.data.current?.organizer as OrganizerDragItem | undefined) ?? null)}
      onDragEnd={(event) => {
        setDragging(null)
        const slot = event.active.data.current?.slot as ShopDaySlot | undefined
        if (slot && event.over?.id === ORGANIZER_DROP_ID && (slot.status === 'PLANNED' || slot.status === 'UNSCHEDULED')) {
          onUnscheduleSlot(slot)
        }
      }}
      onDragCancel={() => setDragging(null)}
    >
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b px-3 py-2 lg:px-4">
            <TimelineLegend showAssigned={hasResources} />
          </div>
          {day.rowsKind !== 'MECHANIC' && !day.isClosed ? (
            <p className="shrink-0 border-b bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground lg:px-4">
              {day.rowsKind === 'BAY'
                ? 'El plan se muestra por elevador.'
                : 'No hay mecánicos en la agenda, así que todo el trabajo sale en la fila del taller.'}{' '}
              Para ver una fila por mecánico, activa “Recibe trabajo en la agenda” en su ficha (Ajustes → Usuarios).
            </p>
          ) : null}
          <TodayTimeline day={day} canPlan={canPlan} onSlotClick={onSlotClick} onMoveSlot={onMoveSlot} onDropOrganizer={onDropOrganizer} />
        </div>
        {canPlan ? <OrganizerColumns handlers={organizer} /> : null}
      </div>
      <DragOverlay modifiers={[snapCenterToCursor]} dropAnimation={null}>
        {dragging ? <OrganizerDragPreview item={dragging} /> : null}
      </DragOverlay>
    </DndContext>
  )
}
