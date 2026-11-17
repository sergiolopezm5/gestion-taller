import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { adjustInventoryRequest } from '@/features/inventory/api/inventory-api'
import type { InventoryItem } from '@/features/inventory/model/types'
import { queryKeys } from '@/shared/api/query-keys'

export function AdjustStockForm({
  item,
  formId = 'adjust-stock-form',
  hideSubmitButton = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  item: InventoryItem
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: () => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()
  const [quantity, setQuantity] = useState(String(item.quantity))
  const [note, setNote] = useState('')

  const mutation = useMutation({
    mutationFn: () =>
      adjustInventoryRequest(item.materialId, {
        delta: Number(quantity) - item.quantity,
        note: note || undefined,
      }),
    onSuccess: async () => {
      setQuantity(String(item.quantity))
      setNote('')
      await queryClient.invalidateQueries({ queryKey: queryKeys.inventory })
      onSuccess?.()
    },
  })

  const numericQuantity = Number(quantity)
  const delta = numericQuantity - item.quantity
  const isQuantityInvalid =
    !Number.isInteger(numericQuantity) || numericQuantity < 0 || delta === 0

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
        if (isQuantityInvalid) return
        mutation.mutate()
      }}
    >
      <div className="rounded-control border bg-muted/30 p-3 text-sm">
        <p className="font-medium">{item.material.name}</p>
        <p className="text-muted-foreground">
          SKU {item.material.sku} | cantidad actual: {item.quantity}
        </p>
      </div>

      <div className="space-y-1">
        <label className="text-[13px] font-medium">Nueva cantidad total</label>
        <input
          required
          type="number"
          step={1}
          min={0}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          placeholder="Ejemplo: 12"
          className="min-h-11 w-full rounded-control border px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:min-h-[30px] lg:text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-[13px] font-medium">Nota (opcional)</label>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Motivo del ajuste"
          className="min-h-20 w-full rounded-control border px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:text-sm"
        />
      </div>

      {isQuantityInvalid ? (
        <p className="text-sm text-destructive">
          La cantidad debe ser entera, mayor o igual a 0 y distinta de la actual.
        </p>
      ) : null}

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending || isQuantityInvalid}>
          {mutation.isPending ? 'Guardando...' : 'Aplicar ajuste'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? (
        <p className="text-sm text-destructive">{mutation.error.message}</p>
      ) : null}
    </form>
  )
}
