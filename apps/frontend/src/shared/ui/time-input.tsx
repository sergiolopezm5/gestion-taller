import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { PickerPlaceholder } from './picker-placeholder'

/**
 * Campo de hora con botón para borrarla: el `<input type="time">` nativo no se deja vaciar
 * bien en iOS ni en Chrome, y una hora vacía tiene significado (cita de solo día, D-362).
 */
export function TimeInput({
  id,
  value,
  onChange,
  disabled,
  step,
  label,
  clearLabel,
  className,
  inputClassName,
  fieldClassName,
  ...aria
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  /** Segundos entre horas sugeridas. */
  step?: number
  /** Nombre accesible del campo (si no hay `<Label htmlFor>`). */
  label?: string
  /** Nombre accesible del botón de borrar. */
  clearLabel?: string
  className?: string
  inputClassName?: string
  /** Clases del contenedor del input (p. ej. un ancho fijo con `flex-none`). */
  fieldClassName?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  return (
    <div className={cn('flex items-center gap-0.5', className)}>
      <div className={cn('relative min-w-0 flex-1', fieldClassName)}>
        <Input
          id={id}
          type="time"
          step={step}
          value={value}
          disabled={disabled}
          aria-label={label}
          aria-invalid={aria['aria-invalid']}
          aria-describedby={aria['aria-describedby']}
          onChange={(event) => onChange(event.target.value)}
          className={inputClassName}
        />
        <PickerPlaceholder text="--:--" show={!value} />
      </div>
      {value && !disabled ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground lg:h-9 lg:w-9"
          aria-label={clearLabel ?? (label ? `Borrar ${label.charAt(0).toLowerCase()}${label.slice(1)}` : 'Borrar la hora')}
          title="Sin hora"
          onClick={(event) => {
            event.stopPropagation()
            onChange('')
          }}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  )
}
