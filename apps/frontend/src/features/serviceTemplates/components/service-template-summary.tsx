import { formatCurrency, formatMinutes } from '@/shared/lib/format'
import {
  calculateTemplateEstimatedMinutes,
  calculateTemplateEstimatedTotal,
} from '@/features/serviceTemplates/lib/template-calculations'
import type { ServiceTemplate } from '@/features/serviceTemplates/model/types'

export function ServiceTemplateSummary({ template }: { template: Pick<ServiceTemplate, 'labors' | 'parts'> }) {
  const laborCount = template.labors?.length ?? 0
  const partCount = template.parts?.length ?? 0
  const minutes = calculateTemplateEstimatedMinutes(template)
  const total = calculateTemplateEstimatedTotal(template)

  return (
    <div className="grid gap-3 rounded-xl border bg-slate-50/80 p-4 md:grid-cols-4">
      <Metric label="Labores" value={String(laborCount)} />
      <Metric label="Materiales" value={String(partCount)} />
      <Metric label="Tiempo" value={minutes > 0 ? formatMinutes(minutes) : '-'} />
      <Metric label="Total estimado" value={total == null ? 'Sin precio' : formatCurrency(total)} />
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  )
}
