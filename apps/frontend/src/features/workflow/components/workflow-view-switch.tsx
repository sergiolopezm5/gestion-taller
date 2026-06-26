import { Columns2, List } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

export type WorkflowViewSwitchValue = 'columns' | 'list'

export function WorkflowViewSwitch({
  value,
  onValueChange,
}: {
  value: WorkflowViewSwitchValue
  onValueChange: (value: WorkflowViewSwitchValue) => void
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onValueChange(next as WorkflowViewSwitchValue)}>
      <TabsList className="h-11 rounded-lg border bg-muted/50 p-1 md:h-10">
        <TabsTrigger value="columns" className="h-9 min-w-9 gap-1.5 rounded-md px-2.5 data-[state=active]:bg-white data-[state=active]:shadow-sm md:h-auto md:gap-2 md:px-3">
          <Columns2 className="h-4 w-4" />
          <span className="hidden md:inline">Columnas</span>
        </TabsTrigger>
        <TabsTrigger value="list" className="h-9 min-w-9 gap-1.5 rounded-md px-2.5 data-[state=active]:bg-white data-[state=active]:shadow-sm md:h-auto md:gap-2 md:px-3">
          <List className="h-4 w-4" />
          <span className="hidden md:inline">Lista</span>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}
