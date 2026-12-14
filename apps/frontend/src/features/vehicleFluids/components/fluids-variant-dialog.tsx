import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { FluidSourceName, FluidVariant } from '@/features/vehicleFluids/model/types'
import { FLUID_SOURCE_LABELS } from '@/features/vehicleFluids/model/types'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'

const FORM_ID = 'fluids-variant-form'

/** Varias variantes del vehículo para la matrícula: el mecánico elige la suya. */
export function FluidsVariantDialog({
  source,
  variants,
  onChoose,
  onCancel,
}: {
  source: FluidSourceName
  variants: FluidVariant[]
  onChoose: (source: FluidSourceName, sourceVehicleId: string) => void
  onCancel: () => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  return (
    <ResponsiveModal
      open
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
      title="Elige la variante del vehículo"
      description={`${FLUID_SOURCE_LABELS[source]} ha encontrado varias versiones para esta matrícula. Elige la que coincide con el motor.`}
      formId={FORM_ID}
      submitLabel="Ver fluidos"
      submitDisabled={!selectedId}
      onCancel={onCancel}
    >
      <form
        id={FORM_ID}
        onSubmit={(event) => {
          event.preventDefault()
          if (selectedId) onChoose(source, selectedId)
        }}
      >
        <div role="radiogroup" aria-label="Variantes del vehículo" className="space-y-2" data-testid="fluids-variant-list">
          {variants.map((variant) => {
            const checked = variant.sourceVehicleId === selectedId
            return (
              <Button
                key={variant.sourceVehicleId}
                type="button"
                role="radio"
                aria-checked={checked}
                variant="outline"
                onClick={() => setSelectedId(variant.sourceVehicleId)}
                className={cn(
                  'h-auto min-h-11 w-full justify-start whitespace-normal break-words px-3 py-2 text-left font-normal',
                  checked && 'border-primary bg-primary/5',
                )}
              >
                {variant.label}
              </Button>
            )
          })}
        </div>
      </form>
    </ResponsiveModal>
  )
}
