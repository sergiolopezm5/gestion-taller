import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { Controller, FormProvider, useFormContext, useWatch } from 'react-hook-form'
import type { ControllerProps, FieldPath, FieldValues } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FormFieldContext, FormItemContext, useFormField, type FormItemPart } from '@/components/ui/use-form-field'
import { cn } from '@/lib/utils'
import { CharCount } from '@/shared/ui/char-count'
// Mensajes de zod en español, configurados una sola vez para todos los formularios (D-372).
import '@/shared/forms/zod-es'

/** Proveedor de react-hook-form: el `<form noValidate>` lo pinta quien lo usa (`formSubmitHandler`). */
const Form = FormProvider

function FormField<TFieldValues extends FieldValues = FieldValues, TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>>(
  props: ControllerProps<TFieldValues, TName>,
) {
  return (
    <FormFieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  )
}

function FormItem({ className, ...props }: React.ComponentProps<'div'>) {
  const id = React.useId()
  const [parts, setParts] = React.useState<ReadonlySet<FormItemPart>>(() => new Set())
  const registerPart = React.useCallback((part: FormItemPart) => {
    setParts((current) => (current.has(part) ? current : new Set(current).add(part)))
    return () =>
      setParts((current) => {
        const next = new Set(current)
        next.delete(part)
        return next
      })
  }, [])
  const value = React.useMemo(() => ({ id, parts, registerPart }), [id, parts, registerPart])
  return (
    <FormItemContext.Provider value={value}>
      <div className={cn('space-y-1', className)} {...props} />
    </FormItemContext.Provider>
  )
}

function FormLabel({ className, children, required, ...props }: React.ComponentProps<typeof Label> & { required?: boolean }) {
  const { error, formItemId } = useFormField()
  return (
    <Label htmlFor={formItemId} className={cn(error && 'text-destructive', className)} {...props}>
      {children}
      {required ? <span className="text-destructive"> *</span> : null}
    </Label>
  )
}

/** Enlaza el control con su etiqueta, su descripción, su contador y su mensaje de error. */
function FormControl({ ...props }: React.ComponentProps<typeof Slot>) {
  const { error, formItemId, formDescriptionId, formMessageId, formCountId, hasDescription, hasCount } = useFormField()
  const describedBy =
    [hasDescription ? formDescriptionId : null, error ? formMessageId : null, hasCount ? formCountId : null]
      .filter(Boolean)
      .join(' ') || undefined
  return <Slot id={formItemId} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...props} />
}

function FormDescription({ className, ...props }: React.ComponentProps<'p'>) {
  const { formDescriptionId, registerPart } = useFormField()
  React.useLayoutEffect(() => registerPart('description'), [registerPart])
  return <p id={formDescriptionId} className={cn('text-xs text-muted-foreground', className)} {...props} />
}

/** Mensaje de error del campo (el de zod o el que puso `applyServerErrors`), o el `children` dado. */
function FormMessage({ className, children, ...props }: React.ComponentProps<'p'>) {
  const { error, formMessageId } = useFormField()
  const body = error ? String(error.message ?? '') : children
  if (!body) return null
  return (
    <p id={formMessageId} className={cn('text-xs text-destructive', className)} {...props}>
      {body}
    </p>
  )
}

/** Contador «N/máx» del campo (reutiliza `shared/ui/char-count`). */
function FormCharCount({ max, className }: { max: number; className?: string }) {
  const { name, formCountId, registerPart } = useFormField()
  React.useLayoutEffect(() => registerPart('count'), [registerPart])
  const { control } = useFormContext()
  const value = useWatch({ control, name }) as unknown
  return <CharCount id={formCountId} value={typeof value === 'string' ? value : ''} max={max} className={className} />
}

type TextFormFieldProps = {
  name: string
  label: React.ReactNode
  /** Límite de caracteres: pone `maxLength` y el contador (el esquema zod lleva el mismo). */
  max?: number
  multiline?: boolean
  rows?: number
  placeholder?: string
  description?: React.ReactNode
  type?: React.HTMLInputTypeAttribute
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  autoComplete?: string
  autoFocus?: boolean
  /** Solo pinta el asterisco: la obligatoriedad la fija el esquema. */
  required?: boolean
  disabled?: boolean
  className?: string
  inputClassName?: string
  /** Para cuando el valor del campo no es el texto tal cual (p. ej. mayúsculas). */
  transform?: (value: string) => string
}

/**
 * Campo de texto completo: etiqueta, control, descripción, contador y mensaje de error con los
 * ids enlazados. Va dentro de un `<Form>`. Es el atajo para los campos de texto de casi todos los
 * formularios; para pickers, selects o interruptores se compone con `FormField` + `FormControl`.
 */
function TextFormField({
  name,
  label,
  max,
  multiline,
  rows,
  placeholder,
  description,
  type,
  inputMode,
  autoComplete,
  autoFocus,
  required,
  disabled,
  className,
  inputClassName,
  transform,
}: TextFormFieldProps) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel required={required}>{label}</FormLabel>
          <FormControl>
            {multiline ? (
              <Textarea
                name={field.name}
                ref={field.ref}
                value={field.value ?? ''}
                onChange={(event) => field.onChange(transform ? transform(event.target.value) : event.target.value)}
                onBlur={field.onBlur}
                maxLength={max}
                rows={rows ?? 3}
                placeholder={placeholder}
                disabled={disabled}
                className={inputClassName}
              />
            ) : (
              <Input
                name={field.name}
                ref={field.ref}
                value={field.value ?? ''}
                onChange={(event) => field.onChange(transform ? transform(event.target.value) : event.target.value)}
                onBlur={field.onBlur}
                type={type}
                inputMode={inputMode}
                autoComplete={autoComplete}
                autoFocus={autoFocus}
                maxLength={max}
                placeholder={placeholder}
                disabled={disabled}
                className={inputClassName}
              />
            )}
          </FormControl>
          {description ? <FormDescription>{description}</FormDescription> : null}
          <div className="flex items-start gap-2 empty:hidden">
            <FormMessage className="min-w-0 flex-1" />
            {max ? <FormCharCount max={max} className="ml-auto" /> : null}
          </div>
        </FormItem>
      )}
    />
  )
}

export {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  FormCharCount,
  TextFormField,
}
export type { TextFormFieldProps }
