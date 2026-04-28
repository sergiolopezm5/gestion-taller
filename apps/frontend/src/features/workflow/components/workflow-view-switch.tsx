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
      <TabsList className="h-10 rounded-lg border bg-muted/50 p-1">
        <TabsTrigger value="columns" className="gap-1.5 rounded-md px-2.5 data-[state=active]:bg-white data-[state=active]:shadow-sm md:gap-2 md:px-3">
          <Columns2 className="h-4 w-4" />
          <span>Columnas</span>
        </TabsTrigger>
        <TabsTrigger value="list" className="gap-1.5 rounded-md px-2.5 data-[state=active]:bg-white data-[state=active]:shadow-sm md:gap-2 md:px-3">
          <List className="h-4 w-4" />
          <span>Lista</span>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}
