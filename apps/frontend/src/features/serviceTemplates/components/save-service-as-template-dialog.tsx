import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveServiceAsTemplateRequest } from '@/features/workOrderServices/api/work-order-services-api'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'

export function SaveServiceAsTemplateDialog({
  open,
  onOpenChange,
  workOrderId,
  service,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workOrderId: string
  service: WorkOrderService | null
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  useEffect(() => {
    if (!service || !open) return
    setName(service.name)
    setDescription(service.description ?? '')
  }, [open, service])

  const saveMutation = useMutation({
    mutationFn: () =>
      saveServiceAsTemplateRequest(workOrderId, service!.id, {
        name: name.trim() || undefined,
        description: description.trim() || null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplates('false') })
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Guardar como predeterminado"
      description="Crea una plantilla a partir de este servicio de la orden."
      formId="save-service-as-template-form"
      submitLabel="Guardar plantilla"
      isSubmitting={saveMutation.isPending}
      submitDisabled={!service || !name.trim()}
      errorMessage={saveMutation.error?.message}
    >
      <form
        id="save-service-as-template-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!service || !name.trim()) return
          saveMutation.mutate()
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="template-name">Nombre</Label>
          <Input id="template-name" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="template-description">Descripción</Label>
          <textarea
            id="template-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="min-h-24 w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
      </form>
    </FormModal>
  )
}
