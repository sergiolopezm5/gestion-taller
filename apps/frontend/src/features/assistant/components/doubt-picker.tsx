import { useLookup } from '@/features/assistant/hooks/use-lookup'
import { doubtLabel } from '@/features/assistant/lib/draft-rules'
import type { ActionDoubt, DoubtOption } from '@/features/assistant/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'

const getId = (option: DoubtOption) => option.id
const getLabel = (option: DoubtOption) => option.label

/** Dudas que además se pueden buscar en el servidor (la lista inicial es solo una muestra). */
const SEARCHABLE: Record<string, 'work-orders'> = { workOrderId: 'work-orders' }

/**
 * Duda con opciones del backend: al elegir una se corrige `resolved` con un PATCH.
 * La de la OT también busca en servidor mientras se escribe.
 */
export function DoubtPicker({
  doubt,
  disabled,
  onResolve,
}: {
  doubt: ActionDoubt
  disabled?: boolean
  onResolve: (field: string, optionId: string) => void
}) {
  const initial = doubt.options ?? []
  const what = doubtLabel(doubt.field)
  const kind = SEARCHABLE[doubt.field]
  const lookup = useLookup(kind ?? 'work-orders', Boolean(kind))

  if (initial.length === 0 && !kind) {
    return (
      <p className="text-sm text-muted-foreground">
        Falta indicar {what}. Usa «Volver a hablar» para decirlo.
      </p>
    )
  }

  const items = kind && lookup.searching ? lookup.items : initial

  return (
    <EntityPicker<DoubtOption>
      label={`¿Cuál es ${what}?`}
      placeholder={`Elige ${what}`}
      searchPlaceholder="Buscar…"
      value={null}
      items={items}
      getItemId={getId}
      getItemLabel={getLabel}
      disabled={disabled}
      maxVisibleItems={5}
      onSearchChange={kind ? lookup.setText : undefined}
      loading={kind ? lookup.loading : undefined}
      listFooter={kind && lookup.searching && lookup.hasMore ? 'Hay más resultados: afina la búsqueda.' : undefined}
      emptyLabel={kind && lookup.failed ? 'No se pudo buscar. Inténtalo de nuevo.' : 'Sin resultados'}
      onSelect={(id) => {
        if (id) onResolve(doubt.field, id)
      }}
    />
  )
}
