import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'

/**
 * Campo numérico (`<input type="number">`) de un `<Form>`: etiqueta, control y mensaje de error.
 * El formulario guarda el texto y el esquema lo valida (`decimalString`, `intString`).
 */
export function NumberFormField({
  name,
  label,
  min = 0,
  max,
  step = 'any',
  integer,
  placeholder,
  description,
  required,
  className,
}: {
  name: string
  label: string
  min?: number
  max?: number
  step?: string
  /** Teclado numérico entero en móvil en vez del decimal. */
  integer?: boolean
  placeholder?: string
  /** Texto de ayuda bajo el campo. */
  description?: string
  required?: boolean
  className?: string
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel required={required}>{label}</FormLabel>
          <FormControl>
            <Input
              {...field}
              value={field.value ?? ''}
              type="number"
              inputMode={integer ? 'numeric' : 'decimal'}
              min={min}
              max={max}
              step={step}
              placeholder={placeholder}
            />
          </FormControl>
          {description ? <FormDescription>{description}</FormDescription> : null}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}
