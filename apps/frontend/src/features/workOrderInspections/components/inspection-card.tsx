import { ChevronDown, ClipboardList } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function InspectionCard({ title = 'Inspección general' }: { title?: string }) {
  return (
    <div className="rounded-2xl border bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
          <p className="font-medium">{title}</p>
        </div>
        <Button size="sm" variant="outline" disabled>
          Pendiente backend
        </Button>
      </div>
      <div className="space-y-3 p-4 text-sm text-muted-foreground">
        <div className="flex items-center gap-2 rounded-lg border border-dashed bg-muted/30 px-3 py-3">
          <ClipboardList className="h-4 w-4" />
          <span>Checklist aún no conectado al backend en este hito.</span>
        </div>
      </div>
    </div>
  )
}
