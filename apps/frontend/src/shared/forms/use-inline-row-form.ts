import { useCallback } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import type { FieldValues, Path, PathValue, Resolver } from 'react-hook-form'
import type { z } from 'zod'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { useReportRowDirty, type ReportRowDirty } from '@/shared/forms/use-dirty-rows'

type Primitive = string | number | boolean | null | undefined

function sameText(a: Primitive, b: Primitive) {
  return String(a ?? '').trim() === String(b ?? '').trim()
}

function sameNumber(a: Primitive, b: Primitive) {
  const left = String(a ?? '').trim()
  const right = String(b ?? '').trim()
  if (left === '' || right === '') return left === right
  return Number(left) === Number(right)
}

/**
 * Fila de una lista editable que guarda campo a campo (D-381, D-383): un `useForm` por fila.
 * Al salir de un campo se valida (`trigger`) y, si es válido y distinto de lo guardado, `save`
 * manda solo ese campo. Si el servidor lo rechaza, el error va a su campo; lo que no tiene campo
 * va a `onError` (el aviso del diálogo). Cuando llegan datos nuevos (`values`) la fila se
 * actualiza sin pisar lo que se está escribiendo (`keepDirtyValues`).
 *
 * `rowProps` va en el contenedor de la fila: guarda al salir de cualquier campo con `name` y Enter
 * sale del campo (los controles sin `name`, como `DurationInput`, llaman a `commit` por su cuenta).
 */
export function useInlineRowForm<TValues extends FieldValues>({
  schema,
  values,
  rowId,
  numericFields = [],
  save,
  onError,
  onDirtyChange,
}: {
  schema: z.ZodType
  /** Valores guardados en el servidor. */
  values: TValues
  rowId: string
  /** Campos que se comparan como número (`45` y `45.00` son lo mismo). */
  numericFields?: ReadonlyArray<Path<TValues>>
  /** Guarda un campo y devuelve la fila tal como quedó en el servidor, si se conoce. */
  save: (name: Path<TValues>, value: PathValue<TValues, Path<TValues>>) => Promise<TValues | undefined>
  onError?: (message: string) => void
  onDirtyChange?: ReportRowDirty
}) {
  const form = useForm<TValues>({
    resolver: zodResolver(schema as never) as unknown as Resolver<TValues>,
    mode: 'onTouched',
    shouldFocusError: false,
    values,
    resetOptions: { keepDirtyValues: true },
  })
  useReportRowDirty(onDirtyChange, rowId, form.formState.isDirty)

  const commit = useCallback(
    async (name: Path<TValues>) => {
      if (!(await form.trigger(name))) return
      const current = form.getValues(name)
      const saved = (values as Record<string, Primitive>)[name]
      const same = numericFields.includes(name) ? sameNumber(current, saved) : sameText(current, saved)
      if (same) {
        form.resetField(name, { defaultValue: saved as PathValue<TValues, Path<TValues>> })
        return
      }
      try {
        const next = await save(name, current)
        const defaultValue = next ? next[name] : current
        form.resetField(name, { defaultValue, keepError: false })
      } catch (error) {
        const banner = applyServerErrors(form, error)
        if (banner) onError?.(banner)
        else void focusFirstError()
      }
    },
    [form, numericFields, onError, save, values],
  )

  const rowProps = {
    onBlur: (event: FocusEvent<HTMLElement>) => {
      const name = (event.target as HTMLInputElement).name
      if (name && name in values) void commit(name as Path<TValues>)
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const target = event.target as HTMLElement
      if (event.key === 'Enter' && target.tagName === 'INPUT') {
        event.preventDefault()
        target.blur()
      }
    },
  }

  return { form, commit, rowProps }
}
