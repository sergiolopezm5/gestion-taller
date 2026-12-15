import { useEffect, useId, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { FluidsSourceLinks } from '@/features/vehicleFluids/components/fluids-source-links'
import { useIadaMakes, useIadaModels, useIadaTypes } from '@/features/vehicleFluids/hooks/use-iada-options'
import {
  IADA_CATEGORIES,
  IADA_CATEGORY_ITEM_LABELS,
  IADA_CATEGORY_LABELS,
  type IadaCandidate,
  type IadaCategory,
  type IadaOption,
  type IadaPreselect,
} from '@/features/vehicleFluids/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'
import { StatusBadge } from '@/shared/ui/status-badge'

const FORM_ID = 'fluids-iada-form'
const getId = (option: IadaOption) => option.id
const getLabel = (option: IadaOption) => option.label

/** Carga y errores de una lista de IADA (marcas, modelos o tipos). */
function useOptionItems(query: { data?: { status: string; items?: IadaOption[] }; isFetching: boolean; isError: boolean }) {
  const items = query.data?.status === 'OK' ? (query.data.items ?? []) : []
  const unavailable = query.isError || (query.data != null && query.data.status !== 'OK')
  return { items, unavailable, loading: query.isFetching && !query.data }
}

/** Turismos o comerciales < 7,5 t (D-451): IADA tiene un catálogo distinto para cada uno. */
function CategoryPicker({ value, onChange }: { value: IadaCategory; onChange: (category: IadaCategory) => void }) {
  const titleId = useId()
  return (
    <div className="space-y-2">
      <p id={titleId} className="text-sm font-medium">
        Tipo de vehículo
      </p>
      <div role="radiogroup" aria-labelledby={titleId} className="grid grid-cols-2 gap-2" data-testid="fluids-iada-category">
        {IADA_CATEGORIES.map((category) => {
          const checked = category === value
          return (
            <Button
              key={category}
              type="button"
              role="radio"
              aria-checked={checked}
              variant="outline"
              onClick={() => onChange(category)}
              className={cn(
                'h-auto min-h-11 whitespace-normal break-words px-3 py-2 font-normal lg:min-h-9',
                checked && 'border-primary bg-primary/5 font-medium',
              )}
              data-testid={`fluids-iada-category-${category}`}
            >
              {IADA_CATEGORY_LABELS[category]}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

function Cascade({
  category,
  preselect,
  typeId,
  onTypeChange,
  onUnavailable,
}: {
  category: IadaCategory
  preselect?: IadaPreselect
  typeId: string | null
  onTypeChange: (typeId: string | null) => void
  onUnavailable: (value: boolean) => void
}) {
  // La marca sugerida solo vale en su categoría: los ids de IADA son distintos en cada una (D-454).
  const suggestion = preselect?.category === category ? preselect : undefined
  const [makeId, setMakeId] = useState<string | null>(suggestion?.makeId ?? null)
  const [modelId, setModelId] = useState<string | null>(null)
  const makesQuery = useIadaMakes(category)
  const modelsQuery = useIadaModels(category, makeId)
  const typesQuery = useIadaTypes(category, modelId)
  const makes = useOptionItems(makesQuery)
  const models = useOptionItems(modelsQuery)
  const types = useOptionItems(typesQuery)
  const suggested = useMemo(() => new Set(suggestion?.models.map((model) => model.modelId) ?? []), [suggestion])
  const sortedModels = useMemo(() => {
    if (!makeId || makeId !== suggestion?.makeId) return models.items
    return [...models.items].sort((a, b) => Number(suggested.has(b.id)) - Number(suggested.has(a.id)))
  }, [models.items, makeId, suggestion, suggested])
  const unavailable = makes.unavailable || models.unavailable || types.unavailable
  useEffect(() => {
    onUnavailable(unavailable)
  }, [unavailable, onUnavailable])

  return (
    <div className="space-y-3" data-testid="fluids-iada-cascade">
      <EntityPicker
        label="Marca"
        placeholder={makes.loading ? 'Cargando marcas…' : 'Elige la marca'}
        searchPlaceholder="Buscar marca…"
        value={makeId}
        items={makes.items}
        getItemId={getId}
        getItemLabel={getLabel}
        disabled={makes.loading || makes.items.length === 0}
        onSelect={(id) => {
          setMakeId(id)
          setModelId(null)
          onTypeChange(null)
        }}
        autoFocusSearch={false}
      />
      {makeId ? (
        <EntityPicker
          label="Modelo"
          placeholder={models.loading ? 'Cargando modelos…' : 'Elige el modelo'}
          searchPlaceholder="Buscar modelo…"
          value={modelId}
          items={sortedModels}
          getItemId={getId}
          getItemLabel={getLabel}
          disabled={models.loading || models.items.length === 0}
          onSelect={(id) => {
            setModelId(id)
            onTypeChange(null)
          }}
          autoFocusSearch={false}
        />
      ) : null}
      {modelId ? (
        <EntityPicker
          label="Tipo"
          placeholder={types.loading ? 'Cargando tipos…' : 'Elige el tipo'}
          searchPlaceholder="Buscar tipo…"
          value={typeId}
          items={types.items}
          getItemId={getId}
          getItemLabel={getLabel}
          disabled={types.loading || types.items.length === 0}
          onSelect={onTypeChange}
          autoFocusSearch={false}
        />
      ) : null}
      {unavailable ? (
        <div className="space-y-1" role="alert" data-testid="fluids-iada-list-unavailable">
          <p className="text-sm text-destructive">IADA no responde ahora mismo. Inténtalo de nuevo en unos minutos.</p>
          <FluidsSourceLinks sources={['IADA']} />
        </div>
      ) : null}
    </div>
  )
}

/**
 * Elegir el tipo de IADA: lista de candidatos del cruce o cascada categoría → marca → modelo →
 * tipo (con las sugerencias del cruce). La categoría empieza en la del cruce (un cruce que acabó en
 * comerciales abre en comerciales) o en turismos. Las listas se piden al abrir la cascada, no antes.
 */
export function FluidsIadaDialog({
  candidates,
  preselect,
  onChoose,
  onCancel,
}: {
  candidates: IadaCandidate[]
  preselect?: IadaPreselect
  onChoose: (typeId: string) => void
  onCancel: () => void
}) {
  const [manual, setManual] = useState(candidates.length === 0)
  const [typeId, setTypeId] = useState<string | null>(null)
  const [listUnavailable, setListUnavailable] = useState(false)
  const [category, setCategory] = useState<IadaCategory>(
    () => preselect?.category ?? candidates[0]?.category ?? 'CARS',
  )
  const mixedCategories = new Set(candidates.map((candidate) => candidate.category)).size > 1

  return (
    <ResponsiveModal
      open
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
      title="Elige el tipo en IADA"
      description={
        manual
          ? 'Busca el vehículo por marca, modelo y tipo para ver sus capacidades.'
          : 'Hay varios tipos posibles en IADA. Elige el que coincide con el vehículo.'
      }
      formId={FORM_ID}
      submitLabel="Ver capacidades"
      submitDisabled={!typeId || listUnavailable}
      onCancel={onCancel}
      isDirty={Boolean(typeId)}
    >
      <form
        id={FORM_ID}
        onSubmit={(event) => {
          event.preventDefault()
          if (typeId) onChoose(typeId)
        }}
      >
        {manual ? (
          <div className="space-y-3">
            <CategoryPicker
              value={category}
              onChange={(next) => {
                if (next === category) return
                setCategory(next)
                setTypeId(null)
              }}
            />
            {/* Otra categoría vacía marca, modelo y tipo, y pide sus marcas. */}
            <Cascade
              key={category}
              category={category}
              preselect={preselect}
              typeId={typeId}
              onTypeChange={setTypeId}
              onUnavailable={setListUnavailable}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div role="radiogroup" aria-label="Tipos posibles en IADA" className="space-y-2" data-testid="fluids-iada-candidates">
              {candidates.map((candidate) => {
                const checked = candidate.typeId === typeId
                return (
                  <Button
                    key={candidate.typeId}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    variant="outline"
                    onClick={() => setTypeId(candidate.typeId)}
                    className={cn(
                      'h-auto min-h-11 w-full justify-start whitespace-normal break-words px-3 py-2 text-left font-normal',
                      checked && 'border-primary bg-primary/5',
                    )}
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words">{candidate.label}</span>
                      {mixedCategories ? <StatusBadge>{IADA_CATEGORY_ITEM_LABELS[candidate.category]}</StatusBadge> : null}
                    </span>
                  </Button>
                )
              })}
            </div>
            <Button
              type="button"
              variant="link"
              className="h-auto px-0"
              onClick={() => {
                setTypeId(null)
                setManual(true)
              }}
            >
              Ninguno coincide: buscar a mano
            </Button>
          </div>
        )}
      </form>
    </ResponsiveModal>
  )
}
