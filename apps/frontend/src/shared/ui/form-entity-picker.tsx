import { useFormField } from '@/components/ui/use-form-field'
import { EntityPicker, type EntityPickerProps } from '@/shared/ui/entity-picker'

/**
 * `EntityPicker` dentro de un `FormField` + `FormItem`: se marca como inválido (`aria-invalid`) y
 * enlaza su botón con el `FormMessage` del campo (`aria-describedby`), como hace `FormControl`
 * con los controles nativos. El picker no es un elemento único, así que no sirve `FormControl`.
 */
export function FormEntityPicker<T>(props: EntityPickerProps<T>) {
  const { error, formMessageId } = useFormField()
  return <EntityPicker<T> {...props} invalid={Boolean(error)} ariaDescribedBy={error ? formMessageId : undefined} />
}
