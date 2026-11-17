import { useState, type ReactNode } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ArrivalCard, ReadyCard, VehicleCard } from '@/features/workflow/components/today/today-cards'
import type { ArrivalItem, TodayBoardData } from '@/features/workflow/lib/today-board'
import type { ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { readStorage, writeStorage } from '@/shared/lib/storage'
import { cn } from '@/lib/utils'

type Section = 'arrivals' | 'onSite' | 'ready'
const SECTION_STORAGE_KEY = 'today:section'
const SECTIONS: Section[] = ['arrivals', 'onSite', 'ready']

function Count({ value, className }: { value: number; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full border bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground',
        className,
      )}
    >
      {value}
    </span>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-control border border-dashed p-4 text-center text-xs text-muted-foreground">{children}</div>
}

/**
 * "Taller": el recorrido del coche en el día. Tres columnas en escritorio
 * (Llegan → En el taller → Para entregar) y pestañas con contador en móvil.
 */
export function TodayBoard({
  board,
  isToday,
  isWorkDay,
  now,
  canPlan,
  canDeliver,
  onReceive,
  onOpenAppointment,
  onPlanVehicle,
}: {
  board: TodayBoardData
  isToday: boolean
  /** Día de trabajo (hoy, o el próximo día abierto si hoy está cerrado): ahí están los coches del taller. */
  isWorkDay: boolean
  now: Date
  canPlan: boolean
  canDeliver: boolean
  onReceive: (appointmentId: string) => void
  onOpenAppointment: (item: Extract<ArrivalItem, { kind: 'appointment' }>) => void
  onPlanVehicle: (vehicle: ShopDayVehicle) => void
}) {
  const isWide = useMediaQuery('(min-width: 1024px)')
  const counts: Record<Section, number> = {
    arrivals: board.arrivals.length,
    onSite: board.onSite.length,
    ready: board.ready.length,
  }
  const [section, setSection] = useState<Section>(() => {
    const stored = readStorage(SECTION_STORAGE_KEY) as Section | null
    if (stored && SECTIONS.includes(stored)) return stored
    return SECTIONS.find((key) => counts[key] > 0) ?? 'onSite'
  })

  const titles: Record<Section, { full: string; short: string }> = {
    arrivals: { full: isToday ? 'Llegan hoy' : 'Llegan', short: 'Llegan' },
    onSite: isWorkDay ? { full: 'En el taller', short: 'En taller' } : { full: 'Con trabajo ese día', short: 'Con trabajo' },
    ready: { full: 'Para entregar', short: 'Entregar' },
  }

  const lists: Record<Section, ReactNode> = {
    arrivals:
      board.arrivals.length === 0 ? (
        <Empty>{isToday ? 'No quedan llegadas' : 'No hay llegadas'}</Empty>
      ) : (
        board.arrivals.map((item) => (
          <ArrivalCard
            key={item.key}
            item={item}
            isToday={isToday}
            canReceive={canPlan}
            onReceive={onReceive}
            onOpenAppointment={onOpenAppointment}
          />
        ))
      ),
    onSite:
      board.onSite.length === 0 ? (
        <Empty>{isWorkDay ? 'No hay coches en el taller' : 'No hay trabajo ese día'}</Empty>
      ) : (
        board.onSite.map((vehicle) => (
          <VehicleCard key={vehicle.workOrderId} vehicle={vehicle} now={now} canPlan={canPlan} onPlan={onPlanVehicle} />
        ))
      ),
    ready:
      board.ready.length === 0 ? (
        <Empty>Nada para entregar todavía</Empty>
      ) : (
        board.ready.map((vehicle) => (
          <ReadyCard key={vehicle.workOrderId} vehicle={vehicle} now={now} canDeliver={canDeliver} />
        ))
      ),
  }

  if (isWide) {
    return (
      <div className="grid min-h-0 flex-1 grid-cols-3">
        {SECTIONS.map((key) => (
          <section key={key} aria-label={titles[key].full} className="flex min-h-0 min-w-0 flex-col border-r bg-background last:border-r-0">
            <header className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
              <h2 className="text-sm font-semibold text-foreground">{titles[key].full}</h2>
              <Count value={counts[key]} />
            </header>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3">{lists[key]}</div>
          </section>
        ))}
      </div>
    )
  }

  return (
    <Tabs
      value={section}
      onValueChange={(next) => {
        setSection(next as Section)
        writeStorage(SECTION_STORAGE_KEY, next)
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="shrink-0 border-b px-3 py-2">
        <TabsList className="grid w-full grid-cols-3">
          {SECTIONS.map((key) => (
            <TabsTrigger key={key} value={key} className="gap-1.5 px-1.5">
              <span className="truncate">{titles[key].short}</span>
              <Count value={counts[key]} className="bg-background" />
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {SECTIONS.map((key) => (
        <TabsContent key={key} value={key} className="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto flex max-w-xl flex-col gap-3 p-3 md:grid md:max-w-none md:grid-cols-2 md:items-start">{lists[key]}</div>
        </TabsContent>
      ))}
    </Tabs>
  )
}
