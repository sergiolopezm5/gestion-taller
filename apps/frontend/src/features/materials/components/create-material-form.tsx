import { useDeferredValue, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { adjustInventoryRequest } from '@/features/inventory/api/inventory-api'
import {
  getInventoryCategoriesRequest,
  getInventorySubcategoriesRequest,
} from '@/features/inventory/api/inventory-api'
import {
  createMaterialRequest,
  previewMaterialSkuRequest,
} from '@/features/materials/api/materials-api'
import {
  createEmptyMaterialFormState,
  getSkuPreviewPlaceholder,
  getSkuPreviewRequestPayload,
  materialFormStateToPayload,
  type MaterialFormMode,
  type MaterialFormState,
} from '@/features/materials/lib/material-form'
import { MaterialFormFields } from '@/features/materials/components/material-form-fields'
import type { Material } from '@/features/materials/model/types'
import { queryKeys } from '@/shared/api/query-keys'

export function CreateMaterialForm({
  formId = 'create-material-form',
  hideSubmitButton = false,
  mode,
  initialName,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  formId?: string
  hideSubmitButton?: boolean
  mode: MaterialFormMode
  initialName?: string
  onSuccess?: (material: Material) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<MaterialFormState>(() => ({
    ...createEmptyMaterialFormState(mode),
    name: initialName ?? '',
  }))
  const [initialStock, setInitialStock] = useState('0')
  const previewPayload = getSkuPreviewRequestPayload(form)
  const deferredPreviewPayload = {
    type: useDeferredValue(previewPayload.type),
    brand: useDeferredValue(previewPayload.brand),
    categoryId: useDeferredValue(previewPayload.categoryId),
    subcategoryId: useDeferredValue(previewPayload.subcategoryId),
  }

  const categoriesQuery = useQuery({
    queryKey: queryKeys.inventoryCategories,
    queryFn: getInventoryCategoriesRequest,
  })
  const subcategoriesQuery = useQuery({
    queryKey: queryKeys.inventorySubcategories(),
    queryFn: () => getInventorySubcategoriesRequest(),
  })
  const skuPreviewQuery = useQuery({
    queryKey: ['materials-sku-preview', deferredPreviewPayload],
    queryFn: () => previewMaterialSkuRequest(deferredPreviewPayload),
  })

  const mutation = useMutation({
    mutationFn: async () => {
      const parsedInitialStock = parseInitialStock(initialStock)
      const material = await createMaterialRequest(materialFormStateToPayload(form))

      if (parsedInitialStock !== 0) {
        try {
          await adjustInventoryRequest(material.id, {
            delta: parsedInitialStock,
            note: 'Stock inicial en creacion',
          })
        } catch (error) {
          setForm(createEmptyMaterialFormState(mode))
          setInitialStock('0')
          await invalidateMaterialQueries(queryClient)
          const message = error instanceof Error ? error.message : 'No se pudo aplicar el stock inicial'
          throw new Error(`Material creado, pero no se pudo aplicar el stock inicial: ${message}`)
        }
      }

      return material
    },
    onSuccess: async (material) => {
      setForm(createEmptyMaterialFormState(mode))
      setInitialStock('0')
      await invalidateMaterialQueries(queryClient)
      onSuccess?.(material)
    },
  })

  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])

  useEffect(() => {
    onErrorMessageChange?.(mutation.error?.message)
  }, [mutation.error, onErrorMessageChange])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm({ ...createEmptyMaterialFormState(mode), name: initialName ?? '' })
    setInitialStock('0')
  }, [mode, initialName])

  const skuValue = skuPreviewQuery.data?.sku ?? getSkuPreviewPlaceholder(mode)
  const skuHelperText = skuPreviewQuery.isFetching
    ? 'Calculando siguiente SKU disponible...'
    : skuPreviewQuery.error
      ? 'No se pudo calcular el preview. El backend generara el SKU al guardar.'
      : undefined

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
        skuValue={skuValue}
        skuHelperText={skuHelperText}
        categories={categoriesQuery.data ?? []}
        subcategories={subcategoriesQuery.data ?? []}
        initialStock={initialStock}
        onInitialStockChange={setInitialStock}
        onChange={(patch) => setForm((prev) => ({ ...prev, ...patch } as MaterialFormState))}
      />

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending || !form.name.trim() || !form.brand.trim()} className="w-full">
          {mutation.isPending ? 'Guardando...' : mode === 'TIRE' ? 'Crear neumatico' : 'Crear material'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive">{mutation.error.message}</p>
      ) : null}
    </form>
  )
}

async function invalidateMaterialQueries(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
    queryClient.invalidateQueries({ queryKey: queryKeys.inventoryLowStock }),
    queryClient.invalidateQueries({ queryKey: ['inventory-search'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.materials() }),
  ])
}

function parseInitialStock(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return 0

  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) {
    throw new Error('El stock inicial debe ser un numero valido')
  }

  if (parsed < 0) {
    throw new Error('El stock inicial no puede ser negativo')
  }

  return parsed
}
