import { ServiceTemplatePickerCard } from '@/features/serviceTemplates/components/service-template-picker-card'
import type { ServiceTemplate } from '@/features/serviceTemplates/model/types'
import { EmptyState } from '@/shared/ui/states'

export function ServiceTemplatePickerList({
  templates,
  applyingTemplateId,
  onApply,
}: {
  templates: ServiceTemplate[]
  applyingTemplateId?: string | null
  onApply: (template: ServiceTemplate) => void
}) {
  if (!templates.length) {
    return (
      <EmptyState
        title="Sin servicios predeterminados"
        subtitle="Crea plantillas desde Ajustes para poder aplicarlas a una orden."
      />
    )
  }

  return (
    <div className="space-y-3">
      {templates.map((template) => (
        <ServiceTemplatePickerCard
          key={template.id}
          template={template}
          onApply={onApply}
          isApplying={applyingTemplateId === template.id}
        />
      ))}
    </div>
  )
}
