import { useDeferredValue, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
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
  getSkuPreviewPlaceholder,
  getSkuPreviewRequestPayload,
  materialFormPayload,
  type MaterialFormMode,
} from '@/features/materials/lib/material-form'
import { MaterialFormFields } from '@/features/materials/components/material-form-fields'
import {
  materialFormDefaults,
  materialFormSchema,
  type MaterialFormValues,
} from '@/features/materials/model/material-form-schema'
import type { Material } from '@/features/materials/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'

/** El material se creó pero el ajuste del stock inicial falló: no hay campo al que culpar. */
class InitialStockError extends Error {}

export function CreateMaterialForm({
  formId = 'create-material-form',
  hideSubmitButton = false,
  mode,
  initialName,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
  onDirtyChange,
}: {
  formId?: string
  hideSubmitButton?: boolean
  mode: MaterialFormMode
  initialName?: string
  onSuccess?: (material: Material) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  /** Error del servidor que no cae en ningún campo (banner del modal); `undefined` lo limpia. */
  onErrorMessageChange?: (message?: string) => void
  /** Si hay cambios sin guardar, para el «¿Descartar cambios?» del modal. */
  onDirtyChange?: (isDirty: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [serverMessage, setServerMessage] = useState<string>()
  const form = useForm<MaterialFormValues>({
    resolver: zodResolver(materialFormSchema),
    defaultValues: materialFormDefaults(undefined, initialName),
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const [brand, categoryId, subcategoryId] = useWatch({
    control: form.control,
    name: ['brand', 'categoryId', 'subcategoryId'],
  })
  const previewPayload = getSkuPreviewRequestPayload({ brand, categoryId, subcategoryId }, mode)
  const deferredPreviewPayload = {
    type: previewPayload.type,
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
    queryKey: queryKeys.materialSkuPreview(deferredPreviewPayload),
    queryFn: () => previewMaterialSkuRequest(deferredPreviewPayload),
  })

  const mutation = useMutation({
    mutationFn: async (values: MaterialFormValues) => {
      const initialStock = values.initialStock.trim() ? Number(values.initialStock) : 0
      const material = await createMaterialRequest(materialFormPayload(values, mode))

      if (initialStock !== 0) {
        try {
          await adjustInventoryRequest(material.id, {
            delta: initialStock,
            note: 'Stock inicial en creación',
          })
        } catch (error) {
          // El material ya existe: se limpia el formulario para no duplicarlo al reintentar.
          form.reset(materialFormDefaults(undefined, initialName))
          await invalidateMaterialQueries(queryClient)
          throw new InitialStockError(
            `Material creado, pero no se pudo aplicar el stock inicial: ${getErrorMessage(error)} Ajusta el stock desde su ficha.`,
          )
        }
      }

      return material
    },
    onSuccess: async (material) => {
      form.reset(materialFormDefaults(undefined, initialName))
      await invalidateMaterialQueries(queryClient)
      onSuccess?.(material)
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
    // El alta rápida puede cambiar el nombre sugerido (u otro modo) con el modal montado.
    form.reset(materialFormDefaults(undefined, initialName))
  }, [form, mode, initialName])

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
      if (error instanceof InitialStockError) {
        showServerMessage(getErrorMessage(error))
        return
      }
      showServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(formId))
    }
  })

  const skuValue = skuPreviewQuery.data?.sku ?? getSkuPreviewPlaceholder(mode)
  const skuHelperText = skuPreviewQuery.isFetching
    ? 'Calculando siguiente SKU disponible...'
    : skuPreviewQuery.error
      ? 'No se pudo calcular el SKU previsto. El servidor lo generará al guardar.'
      : undefined

  return (
    <Form {...form}>
      <form id={formId} noValidate className="space-y-3" onSubmit={submit}>
        <MaterialFormFields
          mode={mode}
          skuValue={skuValue}
          skuHelperText={skuHelperText}
          categories={categoriesQuery.data ?? []}
          subcategories={subcategoriesQuery.data ?? []}
          showInitialStock
        />

        {!hideSubmitButton ? (
          <Button type="submit" disabled={mutation.isPending} className="w-full">
            {mutation.isPending ? 'Guardando...' : mode === 'TIRE' ? 'Crear neumático' : 'Crear material'}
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

async function invalidateMaterialQueries(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
    queryClient.invalidateQueries({ queryKey: queryKeys.inventoryLowStock }),
    queryClient.invalidateQueries({ queryKey: ['inventory-search'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.materials() }),
  ])
}
