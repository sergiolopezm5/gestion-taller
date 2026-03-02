import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { getInspectionTemplatesRequest } from '@/features/inspectionTemplates/api/inspection-templates-api'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'

export function ApplyInspectionTemplateDialog({
  open,
  onOpenChange,
  onApply,
  isSubmitting,
  errorMessage,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onApply: (templateId: string) => void
  isSubmitting?: boolean
  errorMessage?: string
}) {
  const [templateId, setTemplateId] = useState('')

  useEffect(() => {
    if (!open) return
    setTemplateId('')
  }, [open])

  const templatesQuery = useQuery({
    queryKey: queryKeys.inspectionTemplates('false'),
    queryFn: () => getInspectionTemplatesRequest({ archived: 'false' }),
    enabled: open,
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Añadir inspección"
      description="Selecciona una plantilla activa para crear el snapshot en la orden."
      formId="apply-inspection-template-form"
      submitLabel="Crear inspección"
      isSubmitting={isSubmitting}
      submitDisabled={!templateId || templatesQuery.isLoading}
      errorMessage={errorMessage || templatesQuery.error?.message}
      maxWidthClassName="max-w-lg"
    >
      <form
        id="apply-inspection-template-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!templateId) return
          onApply(templateId)
        }}
      >
        <div className="space-y-2">
          <Label>Plantilla</Label>
          <Select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
            <option value="">Selecciona una plantilla</option>
            {(templatesQuery.data ?? []).map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </Select>
        </div>

        {templatesQuery.data?.length === 0 ? (
          <div className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
            No hay plantillas activas disponibles.
          </div>
        ) : null}

        <div className="hidden">
          <Button type="submit" />
        </div>
      </form>
    </FormModal>
  )
}
