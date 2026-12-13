import { useId, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Cloud } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { connectIcloudRequest } from '@/features/calendarIntegrations/api/calendar-integrations-api'
import { ICLOUD_LIMITS } from '@/features/calendarIntegrations/model/limits'
import {
  ICLOUD_SERVER_FIELDS,
  icloudConnectFormSchema,
  type IcloudConnectFormValues,
} from '@/features/calendarIntegrations/model/icloud-connect-form-schema'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'

/** Alta de la cuenta de iCloud (Apple ID + contraseña de app). La contraseña nunca se guarda en el cliente. */
export function IcloudConnectForm() {
  const formId = useId()
  const [serverMessage, setServerMessage] = useState<string>()
  const connectMutation = useMutation({ mutationFn: connectIcloudRequest })
  const form = useForm<IcloudConnectFormValues>({
    resolver: zodResolver(icloudConnectFormSchema),
    defaultValues: { username: '', password: '' },
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const onSubmit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      await connectMutation.mutateAsync({ username: values.username.trim(), appSpecificPassword: values.password })
      form.reset({ username: values.username, password: '' })
      await queryClient.invalidateQueries({ queryKey: queryKeys.calendarIntegrations })
    } catch (error) {
      // Se vacía la contraseña también al fallar: no se deja un secreto en el formulario.
      form.resetField('password', { defaultValue: '' })
      setServerMessage(applyServerErrors(form, error, ICLOUD_SERVER_FIELDS))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <Form {...form}>
      <form
        id={formId}
        noValidate
        className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start"
        onSubmit={onSubmit}
      >
        <TextFormField
          name="username"
          label="Apple ID"
          type="email"
          max={ICLOUD_LIMITS.username}
          autoComplete="username"
          placeholder="tu-correo@icloud.com"
          className="space-y-1.5"
        />
        <TextFormField
          name="password"
          label="Contraseña de app"
          type="password"
          max={ICLOUD_LIMITS.appPasswordMax}
          autoComplete="off"
          placeholder="xxxx-xxxx-xxxx-xxxx"
          className="space-y-1.5"
        />
        <Button type="submit" disabled={connectMutation.isPending} className="md:mt-6">
          <Cloud className="h-4 w-4" />
          {connectMutation.isPending ? 'Conectando…' : 'Conectar'}
        </Button>
        <p className="text-xs text-muted-foreground md:col-span-3">
          No es tu contraseña de Apple: créala en appleid.apple.com → Inicio de sesión y seguridad → Contraseñas de apps. Se
          guarda cifrada y se borra al finalizar la migración.
        </p>
        {serverMessage ? (
          <p role="alert" className="text-sm text-destructive md:col-span-3">
            {serverMessage}
          </p>
        ) : null}
      </form>
    </Form>
  )
}
