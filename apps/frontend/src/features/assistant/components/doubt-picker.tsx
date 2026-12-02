import { doubtLabel } from '@/features/assistant/lib/draft-rules'
import type { ActionDoubt, DoubtOption } from '@/features/assistant/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'

const getId = (option: DoubtOption) => option.id
const getLabel = (option: DoubtOption) => option.label

/** Duda con opciones fijas del backend: al elegir una se corrige `resolved` con un PATCH. */
export function DoubtPicker({
  doubt,
  disabled,
  onResolve,
}: {
  doubt: ActionDoubt
  disabled?: boolean
  onResolve: (field: string, optionId: string) => void
}) {
  const options = doubt.options ?? []
  const what = doubtLabel(doubt.field)

  if (options.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Falta indicar {what}. Descarta la orden y repítela con más detalle.
      </p>
    )
  }

  return (
    <EntityPicker<DoubtOption>
      label={`¿Cuál es ${what}?`}
      placeholder={`Elige ${what}`}
      searchPlaceholder="Buscar…"
      value={null}
      items={options}
      getItemId={getId}
      getItemLabel={getLabel}
      disabled={disabled}
      maxVisibleItems={5}
      onSelect={(id) => {
        if (id) onResolve(doubt.field, id)
      }}
    />
  )
}
