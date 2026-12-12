import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Select } from '@/components/ui/select'
import type { WeeklySchedule } from '@/features/planning/model/types'
import { TenantUserPlanningFields } from '@/features/users/components/tenant-user-planning-fields'
import { createTenantUserRequest, updateTenantUserRequest } from '@/features/users/api/users-api'
import { USER_LIMITS as L } from '@/features/users/model/limits'
import {
  tenantUserCreatePayload,
  tenantUserFormDefaults,
  tenantUserFormSchema,
  tenantUserUpdatePayload,
  type TenantUserFormValues,
} from '@/features/users/model/tenant-user-form-schema'
import { TENANT_USER_ROLE_OPTIONS, type TenantUser } from '@/features/users/model/types'
import { ApiError, getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors, type ServerFieldMap } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { ErrorState } from '@/shared/ui/states'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'

const FORM_ID = 'tenant-user-form'

/** El servidor llama `weeklySchedule.<día>.<tramo>.<campo>` igual que el formulario. */
const SERVER_FIELD_MAP: ServerFieldMap = (path) => {
  if (['displayName', 'email', 'password', 'role', 'productivityPercent', 'calendarColor', 'isSchedulable'].includes(path)) {
    return path
  }
  // `weeklySchedule` a secas no tiene campo que lo pinte: va al banner.
  if (path.startsWith('weeklySchedule.')) return path
  return undefined
}

/** Alta y edición de un usuario del taller. `editingUser` null = alta. */
export function TenantUserFormDialog({
  open,
  editingUser,
  shopSchedule,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  editingUser: TenantUser | null
  shopSchedule?: WeeklySchedule
  onOpenChange: (open: boolean) => void
  /** Tras guardar con éxito (el diálogo ya se ha pedido cerrar). */
  onSaved?: () => void
}) {
  const queryClient = useQueryClient()
  const isCreate = !editingUser
  const [serverMessage, setServerMessage] = useState<string>()
  const formRef = useRef<HTMLFormElement>(null)
  const shopScheduleRef = useRef(shopSchedule)
  shopScheduleRef.current = shopSchedule

  const schema = useMemo(() => tenantUserFormSchema(isCreate), [isCreate])
  const form = useForm<TenantUserFormValues>({
    resolver: zodResolver(schema),
    defaultValues: tenantUserFormDefaults(editingUser, shopSchedule),
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const editingId = editingUser?.id
  useEffect(() => {
    // Cada apertura (alta o edición de otro usuario) empieza con los valores de ese usuario.
    if (!open) return
    form.reset(tenantUserFormDefaults(editingUser, shopScheduleRef.current))
    setServerMessage(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingId, form])

  const invalidateUsers = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.tenantUsers }),
      queryClient.invalidateQueries({ queryKey: queryKeys.me }),
      queryClient.invalidateQueries({ queryKey: queryKeys.usersAssignable }),
    ])
  }

  const createMutation = useMutation({ mutationFn: createTenantUserRequest })
  const updateMutation = useMutation({
    mutationFn: ({ userId, payload }: { userId: string; payload: ReturnType<typeof tenantUserUpdatePayload> }) =>
      updateTenantUserRequest(userId, payload),
  })
  const isPending = createMutation.isPending || updateMutation.isPending

  const guard = useDirtyGuard({ open, onOpenChange, isDirty: form.formState.isDirty })

  // El autorrelleno del navegador (p. ej. Llavero de iCloud en Safari) puede rellenar los campos
  // sin disparar onChange: se vuelca el valor real del DOM al formulario antes de validar.
  const syncAutofill = () => {
    if (!formRef.current) return
    const data = new FormData(formRef.current)
    for (const name of ['displayName', 'email', 'password'] as const) {
      const raw = data.get(name)
      if (typeof raw === 'string' && raw !== form.getValues(name)) {
        form.setValue(name, raw, { shouldValidate: false })
      }
    }
  }

  const submit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      if (editingUser) {
        await updateMutation.mutateAsync({ userId: editingUser.id, payload: tenantUserUpdatePayload(values) })
      } else {
        await createMutation.mutateAsync(tenantUserCreatePayload(values))
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        // Email duplicado: el único 409 de estas rutas.
        form.setError('email', { type: 'server', message: getErrorMessage(error) })
        setServerMessage(undefined)
      } else if (error instanceof ApiError && error.status === 403) {
        setServerMessage('No tienes permiso para gestionar usuarios de este taller.')
      } else {
        setServerMessage(applyServerErrors(form, error, SERVER_FIELD_MAP))
      }
      void focusFirstError(formRef.current)
      return
    }
    await invalidateUsers()
    onOpenChange(false)
    onSaved?.()
  })

  const title = editingUser ? 'Editar usuario' : 'Nuevo usuario'
  const description = editingUser
    ? 'Actualiza el email o el rol del usuario seleccionado.'
    : 'Crea un usuario para el taller con email, contraseña y rol.'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent {...guard.dirtyProps} onRequestClose={guard.requestClose} className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            id={FORM_ID}
            ref={formRef}
            className="space-y-4 px-6 py-5"
            noValidate
            onSubmit={(event) => {
              syncAutofill()
              return submit(event)
            }}
          >
            {serverMessage ? <ErrorState message={serverMessage} /> : null}

            <TextFormField
              name="displayName"
              label="Nombre visible (opcional)"
              max={L.displayName}
              autoComplete="off"
              placeholder="Nombre y apellidos"
            />
            <TextFormField
              name="email"
              label="Email"
              type="email"
              autoComplete="off"
              max={L.email}
              placeholder="usuario@taller.com"
              required
            />
            {isCreate ? (
              <TextFormField
                name="password"
                label="Contraseña"
                type="password"
                autoComplete="new-password"
                max={L.passwordMax}
                placeholder={`Mínimo ${L.passwordMin} caracteres`}
                description={`Entre ${L.passwordMin} y ${L.passwordMax} caracteres.`}
                required
              />
            ) : null}

            <FormField
              name="role"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Rol</FormLabel>
                  <FormControl>
                    <Select
                      name={field.name}
                      ref={field.ref}
                      value={field.value}
                      onBlur={field.onBlur}
                      onChange={(event) => {
                        const role = event.target.value as TenantUserFormValues['role']
                        field.onChange(role)
                        // Al crear, los mecánicos reciben trabajo por defecto.
                        if (isCreate) form.setValue('isSchedulable', role === 'MECHANIC', { shouldDirty: true })
                      }}
                    >
                      {TENANT_USER_ROLE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <TenantUserPlanningFields shopSchedule={shopSchedule} />

            <DialogFooter className="px-0 pb-0">
              <Button type="button" variant="outline" onClick={guard.requestClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {editingUser
                  ? isPending
                    ? 'Guardando...'
                    : 'Guardar cambios'
                  : isPending
                    ? 'Creando...'
                    : 'Crear usuario'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
