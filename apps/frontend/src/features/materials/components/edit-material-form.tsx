import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
import { updateMaterialRequest } from '@/features/materials/api/materials-api'
import type { Material } from '@/features/materials/model/types'
import {
  getInventoryCategoriesRequest,
  getInventorySubcategoriesRequest,
} from '@/features/inventory/api/inventory-api'
import { MaterialFormFields } from '@/features/materials/components/material-form-fields'
import { materialFormPayload, type MaterialFormMode } from '@/features/materials/lib/material-form'
import {
  materialFormDefaults,
  materialFormSchema,
  type MaterialFormValues,
} from '@/features/materials/model/material-form-schema'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'

export function EditMaterialForm({
  material,
  formId = 'edit-material-form',
  hideSubmitButton = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
  onDirtyChange,
}: {
  material: Material
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: () => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  /** Error del servidor que no cae en ningún campo (banner del modal); `undefined` lo limpia. */
  onErrorMessageChange?: (message?: string) => void
  /** Si hay cambios sin guardar, para el «¿Descartar cambios?» del modal. */
  onDirtyChange?: (isDirty: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [serverMessage, setServerMessage] = useState<string>()
  const mode: MaterialFormMode = material.type === 'TIRE' ? 'TIRE' : 'STANDARD'
  const form = useForm<MaterialFormValues>({
    resolver: zodResolver(materialFormSchema),
    defaultValues: materialFormDefaults(material),
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const categoriesQuery = useQuery({
    queryKey: queryKeys.inventoryCategories,
    queryFn: getInventoryCategoriesRequest,
  })
  const subcategoriesQuery = useQuery({
    queryKey: queryKeys.inventorySubcategories(),
    queryFn: () => getInventorySubcategoriesRequest(),
  })

  const mutation = useMutation({
    mutationFn: (values: MaterialFormValues) => updateMaterialRequest(material.id, materialFormPayload(values, mode)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventoryLowStock }),
        queryClient.invalidateQueries({ queryKey: ['inventory-search'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.materials() }),
      ])
      onSuccess?.()
    },
  })

  const { isDirty } = form.formState
  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  useEffect(() => {
    form.reset(materialFormDefaults(material), { keepDirtyValues: true })
  }, [form, material])

  const showServerMessage = (message?: string) => {
    setServerMessage(message)
    onErrorMessageChange?.(message)
  }

  const submit = formSubmitHandler(form, async (values) => {
    if (mutation.isPending) return
    showServerMessage(undefined)
    try {
      await mutation.mutateAsync(values)
    } catch (error) {
      showServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <Form {...form}>
      <form id={formId} noValidate className="space-y-3" onSubmit={submit}>
        <MaterialFormFields
          mode={mode}
          skuValue={material.sku}
          skuHelperText="SKU actual. No editable desde este formulario."
          categories={categoriesQuery.data ?? []}
          subcategories={subcategoriesQuery.data ?? []}
        />

        {!hideSubmitButton ? (
          <Button type="submit" disabled={mutation.isPending} className="w-full">
            {mutation.isPending ? 'Guardando...' : mode === 'TIRE' ? 'Guardar neumático' : 'Guardar material'}
          </Button>
        ) : null}

        {!hideSubmitButton && serverMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {serverMessage}
          </p>
        ) : null}
      </form>
    </Form>
  )
}
