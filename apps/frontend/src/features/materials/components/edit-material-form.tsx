import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { updateMaterialRequest } from '@/features/materials/api/materials-api'
import type { Material } from '@/features/materials/model/types'
import {
  getInventoryCategoriesRequest,
  getInventorySubcategoriesRequest,
} from '@/features/inventory/api/inventory-api'
import { MaterialFormFields } from '@/features/materials/components/material-form-fields'
import {
  materialFormStateToPayload,
  materialToFormState,
  type MaterialFormMode,
  type MaterialFormState,
} from '@/features/materials/lib/material-form'
import { queryKeys } from '@/shared/api/query-keys'

export function EditMaterialForm({
  material,
  formId = 'edit-material-form',
  hideSubmitButton = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  material: Material
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: () => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<MaterialFormState>(() => materialToFormState(material))
  const mode: MaterialFormMode = material.type === 'TIRE' ? 'TIRE' : 'STANDARD'

  const categoriesQuery = useQuery({
    queryKey: queryKeys.inventoryCategories,
    queryFn: getInventoryCategoriesRequest,
  })
  const subcategoriesQuery = useQuery({
    queryKey: queryKeys.inventorySubcategories(),
    queryFn: () => getInventorySubcategoriesRequest(),
  })

  useEffect(() => {
    setForm(materialToFormState(material))
  }, [material])

  const mutation = useMutation({
    mutationFn: () => updateMaterialRequest(material.id, materialFormStateToPayload(form)),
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

  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])

  useEffect(() => {
    onErrorMessageChange?.(mutation.error?.message)
  }, [mutation.error, onErrorMessageChange])

  return (
    <form
      id={formId}
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        mutation.mutate()
      }}
    >
      <MaterialFormFields
        mode={mode}
        value={form}
        skuValue={material.sku}
        skuHelperText="SKU actual. No editable desde este formulario."
        categories={categoriesQuery.data ?? []}
        subcategories={subcategoriesQuery.data ?? []}
        onChange={(patch) => setForm((prev) => ({ ...prev, ...patch } as MaterialFormState))}
      />

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending} className="w-full">
          {mutation.isPending ? 'Guardando...' : mode === 'TIRE' ? 'Guardar neumatico' : 'Guardar material'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive">{mutation.error.message}</p>
      ) : null}
    </form>
  )
}
