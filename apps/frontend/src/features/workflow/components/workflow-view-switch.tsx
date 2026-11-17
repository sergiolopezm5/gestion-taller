import { CalendarClock, Columns2, List } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

export type WorkflowViewSwitchValue = 'today' | 'columns' | 'list'

const triggerClass =
  'min-w-11 gap-1.5 px-2.5 data-[state=active]:bg-background data-[state=active]:shadow-control lg:min-w-[30px] lg:gap-2 lg:px-2.5'

export function WorkflowViewSwitch({
  value,
  onValueChange,
  showToday = false,
}: {
  value: WorkflowViewSwitchValue
  onValueChange: (value: WorkflowViewSwitchValue) => void
  showToday?: boolean
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onValueChange(next as WorkflowViewSwitchValue)}>
      <TabsList className="rounded-control border bg-muted">
        {showToday ? (
          <TabsTrigger value="today" className={triggerClass}>
            <CalendarClock className="h-4 w-4" />
            <span className="hidden sm:inline">Hoy</span>
          </TabsTrigger>
        ) : null}
        <TabsTrigger value="columns" className={triggerClass}>
          <Columns2 className="h-4 w-4" />
          <span className="hidden sm:inline">Tablero</span>
        </TabsTrigger>
        <TabsTrigger value="list" className={triggerClass}>
          <List className="h-4 w-4" />
          <span className="hidden sm:inline">Lista</span>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}
