import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InspectionCard } from '@/features/workOrderInspections/components/inspection-card'

export function InspectionsTab() {
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input disabled placeholder="Buscar inspecciones..." className="pl-9" />
          </div>
          <Button disabled>
            <Plus className="h-4 w-4" />
            Nueva inspección
          </Button>
        </div>
      </div>

      <InspectionCard title="Recepción del vehículo" />
      <InspectionCard title="Checklist de mantenimiento" />
    </section>
  )
}
