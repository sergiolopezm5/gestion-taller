import * as React from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { PickerPlaceholder } from './picker-placeholder'

type DateInputProps = Omit<React.ComponentProps<'input'>, 'type' | 'placeholder'>

/**
 * Campo de fecha nativo (`yyyy-mm-dd`). En iOS, que no pinta nada si está vacío, muestra «dd/mm/aaaa».
 * `className` va al contenedor (ancho) y `inputClassName` al input.
 */
export const DateInput = React.forwardRef<HTMLInputElement, DateInputProps & { inputClassName?: string }>(
  ({ className, inputClassName, value, ...props }, ref) => (
    <div className={cn('relative', className)}>
      <Input ref={ref} type="date" value={value} className={inputClassName} {...props} />
      <PickerPlaceholder text="dd/mm/aaaa" show={value === '' || value == null} />
    </div>
  ),
)
DateInput.displayName = 'DateInput'
