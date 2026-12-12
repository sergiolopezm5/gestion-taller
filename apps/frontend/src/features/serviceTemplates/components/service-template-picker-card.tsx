import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatCurrency, formatMinutes } from '@/shared/lib/format'
import {
  calculateTemplateEstimatedMinutes,
  calculateTemplateEstimatedTotal,
} from '@/features/serviceTemplates/lib/template-calculations'
import type { ServiceTemplate } from '@/features/serviceTemplates/model/types'

export function ServiceTemplatePickerCard({
  template,
  onApply,
  isApplying,
}: {
  template: ServiceTemplate
  onApply: (template: ServiceTemplate) => void
  isApplying?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const minutes = calculateTemplateEstimatedMinutes(template)
  const total = calculateTemplateEstimatedTotal(template)
  const hasPlaceholders = (template.parts ?? []).some((part) => part.isPlaceholder)
  const hasStock = (template.parts ?? []).some((part) => !part.isPlaceholder && part.inventoryItemId)

  return (
    <div className="rounded-xl border bg-white shadow-sm">
      <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
        >
          <span className="mt-0.5 text-muted-foreground">
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{template.name}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {template.description || 'Sin descripción'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {hasStock ? <Tag text="Con stock" /> : null}
              {hasPlaceholders ? <Tag text="Con placeholders" /> : null}
            </div>
          </div>
        </button>

        <div className="grid grid-cols-3 gap-3 text-xs text-slate-600 md:min-w-[320px]">
          <Stat label="Labores" value={String(template.labors?.length ?? 0)} />
          <Stat label="Materiales" value={String(template.parts?.length ?? 0)} />
          <Stat label="Tiempo" value={minutes > 0 ? formatMinutes(minutes) : '-'} />
        </div>

        <div className="flex items-center justify-between gap-3 md:min-w-[220px] md:justify-end">
          <span className="text-sm font-semibold text-slate-900">
            {total == null ? 'Sin precio' : formatCurrency(total)}
          </span>
          <Button type="button" size="sm" onClick={() => onApply(template)} disabled={isApplying}>
            {isApplying ? 'Añadiendo...' : 'Añadir a la OT'}
          </Button>
        </div>
      </div>

      {expanded ? (
        <div className="border-t px-4 py-4">
          <div className="grid gap-4 md:grid-cols-2">
            <section className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-900">Labores</h4>
              {template.labors?.length ? (
                <div className="space-y-2">
                  {template.labors.map((labor) => (
                    <div key={labor.id} className="rounded-lg border bg-slate-50 p-3">
                      <p className="text-sm font-medium text-slate-900">{labor.name}</p>
                      {labor.description ? (
                        <p className="mt-1 text-xs text-muted-foreground">{labor.description}</p>
                      ) : null}
                      <p className="mt-2 text-xs text-slate-600">
                        {labor.estimatedMinutes ? formatMinutes(labor.estimatedMinutes) : 'Sin tiempo'}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Sin labores definidas.</p>
              )}
            </section>

            <section className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-900">Materiales</h4>
              {template.parts?.length ? (
                <div className="space-y-2">
                  {template.parts.map((part) => (
                    <div key={part.id} className="rounded-lg border bg-slate-50 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{part.nameSnapshot}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {part.isPlaceholder
                              ? `Placeholder: ${part.placeholderLabel || 'Sin etiqueta'}`
                              : part.referenceSnapshot || 'Inventario'}
                          </p>
                        </div>
                        <Tag text={part.isPlaceholder ? 'Placeholder' : 'Inventario'} />
                      </div>
                      <p className="mt-2 text-xs text-slate-600">
                        {String(part.quantity)} {part.unit || ''}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Sin materiales definidos.</p>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function Tag({ text }: { text: string }) {
  return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">{text}</span>
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  )
}
