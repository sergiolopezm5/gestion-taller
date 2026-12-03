import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DoubtOption } from '@/features/assistant/model/types'
import { cn } from '@/lib/utils'

/**
 * Lista táctil de opciones (huecos, citas): una marcada o ninguna. Cada opción es un botón de
 * ancho completo y texto que se parte en varias líneas, legible a 360 px.
 */
export function ChoiceList({
  legend,
  options,
  selectedId,
  disabled,
  onSelect,
}: {
  legend: string
  options: DoubtOption[]
  /** Opción marcada; `null` = ninguna (hay que elegir). */
  selectedId: string | null
  disabled?: boolean
  onSelect: (id: string) => void
}) {
  return (
    <div role="radiogroup" aria-label={legend} className="space-y-2">
      {options.map((option) => {
        const selected = option.id === selectedId
        return (
          <Button
            key={option.id}
            type="button"
            variant="outline"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            className={cn(
              'h-auto min-h-11 w-full justify-between gap-3 whitespace-normal py-2 text-left font-normal',
              selected && 'border-primary bg-primary/10 font-medium',
            )}
            onClick={() => {
              if (!selected) onSelect(option.id)
            }}
          >
            <span className="min-w-0 flex-1">{option.label}</span>
            {selected ? <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> : null}
          </Button>
        )
      })}
    </div>
  )
}
