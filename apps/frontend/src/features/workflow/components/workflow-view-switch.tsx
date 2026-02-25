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
      <TabsList className="h-11 rounded-lg border bg-white/90 p-1">
        <TabsTrigger value="columns" className="gap-2 rounded-md px-3">
          <Columns2 className="h-4 w-4" />
          <span>Columns</span>
        </TabsTrigger>
        <TabsTrigger value="list" className="gap-2 rounded-md px-3">
          <List className="h-4 w-4" />
          <span>List</span>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}
