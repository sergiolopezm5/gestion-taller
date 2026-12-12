import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { adjustInventoryRequest } from '@/features/inventory/api/inventory-api'
import {
  adjustStockFormSchema,
  adjustStockPayload,
  currentStockOf,
  type AdjustStockFormValues,
} from '@/features/inventory/model/adjust-stock-form-schema'
import { INVENTORY_LIMITS } from '@/features/inventory/model/limits'
import type { InventoryItem } from '@/features/inventory/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { formatDecimal } from '@/shared/lib/format'
import { NumberFormField } from '@/shared/ui/number-form-field'

/**
 * Ajuste de stock: se indica el total nuevo y el delta se calcula contra el stock actual.
 * Lo usan el catálogo y la ficha del artículo dentro de su `FormModal`.
 */
export function AdjustStockForm({
  item,
  formId = 'adjust-stock-form',
  hideSubmitButton = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
  onDirtyChange,
}: {
  item: InventoryItem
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
  const current = currentStockOf(item)
  const [serverMessage, setServerMessage] = useState<string>()

  const schema = useMemo(() => adjustStockFormSchema(current), [current])
  const form = useForm<AdjustStockFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { total: String(current), note: '' },
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const mutation = useMutation({
    mutationFn: (payload: ReturnType<typeof adjustStockPayload>) => adjustInventoryRequest(item.materialId, payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventoryLowStock }),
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

  const showServerMessage = (message?: string) => {
    setServerMessage(message)
    onErrorMessageChange?.(message)
  }

  const submit = formSubmitHandler(form, async (values) => {
    if (mutation.isPending) return
    showServerMessage(undefined)
    try {
      await mutation.mutateAsync(adjustStockPayload(values, current))
    } catch (error) {
      showServerMessage(applyServerErrors(form, error, { delta: 'total' }))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <Form {...form}>
      <form id={formId} noValidate className="space-y-4" onSubmit={submit}>
        <div className="rounded-surface border bg-muted/30 p-3 text-sm">
          <p className="font-medium">{item.material.name}</p>
          <p className="text-muted-foreground">
            SKU {item.material.sku} · Stock actual: {formatDecimal(current, 3)} {item.material.unit}
          </p>
        </div>

        <NumberFormField name="total" label="Nuevo total" required />
        <TextFormField
          name="note"
          label="Nota (opcional)"
          multiline
          rows={3}
          max={INVENTORY_LIMITS.adjustNote}
          placeholder="Motivo del ajuste"
        />

        {!hideSubmitButton ? (
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Guardando...' : 'Aplicar ajuste'}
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
