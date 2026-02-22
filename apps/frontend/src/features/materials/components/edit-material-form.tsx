import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { updateMaterialRequest } from '@/features/materials/api/materials-api'
import type { Material } from '@/features/materials/model/types'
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

  const [sku, setSku] = useState(material.sku)
  const [name, setName] = useState(material.name)
  const [brand, setBrand] = useState(material.brand)
  const [unit, setUnit] = useState(material.unit)

  useEffect(() => {
    setSku(material.sku)
    setName(material.name)
    setBrand(material.brand)
    setUnit(material.unit)
  }, [material])

  const mutation = useMutation({
    mutationFn: () => updateMaterialRequest(material.id, { sku, name, brand, unit }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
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
      className="grid gap-3 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        mutation.mutate()
      }}
    >
      <div className="space-y-1">
        <label className="text-sm font-medium">SKU</label>
        <input
          required
          value={sku}
          onChange={(event) => setSku(event.target.value)}
          placeholder="MAT-001"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Unidad</label>
        <input
          required
          value={unit}
          onChange={(event) => setUnit(event.target.value)}
          placeholder="unidad"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1 md:col-span-2">
        <label className="text-sm font-medium">Nombre</label>
        <input
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Filtro de aceite"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1 md:col-span-2">
        <label className="text-sm font-medium">Marca</label>
        <input
          required
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
          placeholder="Bosch"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending} className="md:col-span-2">
          {mutation.isPending ? 'Guardando...' : 'Guardar cambios'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive md:col-span-2">{mutation.error.message}</p>
      ) : null}
    </form>
  )
}
