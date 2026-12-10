import { cn } from '@/lib/utils'

const FUEL_LEVEL_OPTIONS = [13, 25, 38, 50, 63, 75, 88, 100] as const

export type FuelLevelValue = (typeof FUEL_LEVEL_OPTIONS)[number]

export function FuelLevelSelector({
  value,
  onChange,
  disabled,
  className,
}: {
  value: number | null
  onChange: (value: FuelLevelValue | null) => void
  disabled?: boolean
  className?: string
}) {
  const selectedIndex = FUEL_LEVEL_OPTIONS.findIndex((option) => option === value)

  return (
    <div className={cn('w-full min-w-0 space-y-1.5', className)}>
      <div role="radiogroup" aria-label="Nivel de combustible" className="grid grid-cols-8 gap-1 sm:gap-1.5">
        {FUEL_LEVEL_OPTIONS.map((option, index) => {
          const isSelected = selectedIndex === index
          const isFilled = selectedIndex >= 0 && index <= selectedIndex
          const isFirstFilled = isFilled && index === 0

          return (
            <button
              key={option}
              type="button"
              aria-label={`Combustible ${option}%`}
              aria-pressed={isSelected}
              disabled={disabled}
              onClick={() => onChange(isSelected ? null : option)}
              className={cn(
                'h-4 min-w-0 rounded-full border text-[0px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                'disabled:cursor-not-allowed disabled:opacity-60',
                // Lleno en amarillo claro; el primer tramo (reserva) en rojo.
                isFirstFilled
                  ? 'border-destructive/50 bg-destructive/15'
                  : isFilled
                    ? 'border-warning/40 bg-warning/20'
                    : 'border-border bg-muted hover:bg-muted/70',
              )}
            >
              <span className="sr-only">{option}%</span>
            </button>
          )
        })}
      </div>
      <div aria-hidden="true" className="relative h-4 text-[11px] font-medium leading-none text-muted-foreground">
        <span className="absolute left-0 top-0">E</span>
        <span className="absolute left-1/4 top-0 -translate-x-1/2">1/4</span>
        <span className="absolute left-1/2 top-0 -translate-x-1/2">1/2</span>
        <span className="absolute left-3/4 top-0 -translate-x-1/2">3/4</span>
        <span className="absolute right-0 top-0">F</span>
      </div>
    </div>
  )
}
