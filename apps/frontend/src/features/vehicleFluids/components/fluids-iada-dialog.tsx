import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { FluidsSourceLinks } from '@/features/vehicleFluids/components/fluids-source-links'
import { useIadaMakes, useIadaModels, useIadaTypes } from '@/features/vehicleFluids/hooks/use-iada-options'
import type { IadaCandidate, IadaOption, IadaPreselect } from '@/features/vehicleFluids/model/types'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'

const FORM_ID = 'fluids-iada-form'
const getId = (option: IadaOption) => option.id
const getLabel = (option: IadaOption) => option.label

/** Carga y errores de una lista de IADA (marcas, modelos o tipos). */
function useOptionItems(query: { data?: { status: string; items?: IadaOption[] }; isFetching: boolean; isError: boolean }) {
  const items = query.data?.status === 'OK' ? (query.data.items ?? []) : []
  const unavailable = query.isError || (query.data != null && query.data.status !== 'OK')
  return { items, unavailable, loading: query.isFetching && !query.data }
}

function Cascade({
  preselect,
  typeId,
  onTypeChange,
  onUnavailable,
}: {
  preselect?: IadaPreselect
  typeId: string | null
  onTypeChange: (typeId: string | null) => void
  onUnavailable: (value: boolean) => void
}) {
  const [makeId, setMakeId] = useState<string | null>(preselect?.makeId ?? null)
  const [modelId, setModelId] = useState<string | null>(null)
  const makesQuery = useIadaMakes(true)
  const modelsQuery = useIadaModels(makeId)
  const typesQuery = useIadaTypes(modelId)
  const makes = useOptionItems(makesQuery)
  const models = useOptionItems(modelsQuery)
  const types = useOptionItems(typesQuery)
  const suggested = useMemo(() => new Set(preselect?.models.map((model) => model.modelId) ?? []), [preselect])
  const sortedModels = useMemo(() => {
    if (!makeId || makeId !== preselect?.makeId) return models.items
    return [...models.items].sort((a, b) => Number(suggested.has(b.id)) - Number(suggested.has(a.id)))
  }, [models.items, makeId, preselect, suggested])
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
 * Elegir el tipo de IADA: lista de candidatos del cruce o cascada marca → modelo → tipo (con las
 * sugerencias del cruce). Las listas se piden al abrir la cascada, no antes.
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
          <Cascade preselect={preselect} typeId={typeId} onTypeChange={setTypeId} onUnavailable={setListUnavailable} />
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
                    {candidate.label}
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
