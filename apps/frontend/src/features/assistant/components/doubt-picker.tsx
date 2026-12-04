import { useLookup } from '@/features/assistant/hooks/use-lookup'
import { selectedOptionId } from '@/features/assistant/lib/appointment-edits'
import { doubtLabel } from '@/features/assistant/lib/draft-rules'
import type { ActionDoubt, DoubtOption } from '@/features/assistant/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'

const getId = (option: DoubtOption) => option.id
const getLabel = (option: DoubtOption) => option.label

/** Dudas que además se pueden buscar en el servidor (la lista inicial es solo una muestra). */
const SEARCHABLE: Record<string, 'work-orders'> = { workOrderId: 'work-orders' }

/** Para una duda que el backend no deja corregir desde la tarjeta. */
export const CORRECT_BY_TEXT_HINT = 'Corrígelo con «Corregir texto» o «Volver a hablar».'

/**
 * Duda con opciones del backend: al elegir una se corrige `resolved` con un PATCH.
 * La de la OT también busca en servidor mientras se escribe. Muestra el `message` del backend y,
 * en una `CHOICE`, la opción que ya está elegida. Sin opciones ni buscador, el motivo y cómo corregirlo.
 */
export function DoubtPicker({
  doubt,
  disabled,
  label,
  onResolve,
}: {
  doubt: ActionDoubt
  disabled?: boolean
  /** Etiqueta del selector; por defecto «¿Cuál es …?». */
  label?: string
  onResolve: (field: string, optionId: string) => void
}) {
  const initial = doubt.options ?? []
  const what = doubtLabel(doubt.field)
  const kind = SEARCHABLE[doubt.field]
  const lookup = useLookup(kind ?? 'work-orders', Boolean(kind))
  const message = doubt.message ? <p className="text-sm text-muted-foreground">{doubt.message}</p> : null

  if (initial.length === 0 && !kind) {
    return (
      <div className="space-y-1">
        {message}
        <p className="text-sm text-muted-foreground">
          {doubt.message ? '' : `No se ha podido concretar ${what}. `}
          {CORRECT_BY_TEXT_HINT}
        </p>
      </div>
    )
  }

  const items = kind && lookup.searching ? lookup.items : initial

  return (
    <div className="space-y-1">
      {message}
      <EntityPicker<DoubtOption>
        label={label ?? `¿Cuál es ${what}?`}
        placeholder={`Elige ${what}`}
        searchPlaceholder="Buscar…"
        value={selectedOptionId(doubt)}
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
    </div>
  )
}
