import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { RotateCcw } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { useAuth } from '@/features/auth/model/auth-store'
import {
  getAppearanceSettingsRequest,
  updateSettingsRequest,
} from '@/features/settings/api/settings-api'
import {
  DEFAULT_APPEARANCE,
  applyAppearanceTheme,
  cacheTenantAppearance,
  getContrastingForeground,
  normalizeAppearance,
  normalizeHexColor,
} from '@/features/settings/lib/appearance-theme'
import { useUnsavedChangesGuard } from '@/features/settings/hooks/use-unsaved-changes-guard'
import { appearanceFormSchema, type AppearanceFormValues } from '@/features/settings/model/appearance-form-schema'
import type { TenantAppearance } from '@/features/settings/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { PageSurface } from '@/shared/ui/page-surface'
import { ErrorState, LoadingState } from '@/shared/ui/states'

const FORM_ID = 'appearance-settings-form'

export function SettingsAparienciaPage() {
  const { user } = useAuth()
  const tenantId = user?.tenantId ?? ''
  const appearanceQuery = useQuery({
    queryKey: queryKeys.settingsAppearance(tenantId),
    queryFn: getAppearanceSettingsRequest,
    enabled: Boolean(tenantId),
  })

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Apariencia</h2>
        <p className="text-sm text-muted-foreground">
          Personaliza la identidad del taller y las acciones principales para todos los usuarios.
        </p>
      </header>

      {appearanceQuery.isLoading ? <LoadingState label="Cargando apariencia..." /> : null}
      {appearanceQuery.error ? (
        <ErrorState
          message="No hemos podido cargar la apariencia del taller."
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => void appearanceQuery.refetch()}
              disabled={appearanceQuery.isFetching}
            >
              {appearanceQuery.isFetching ? 'Reintentando...' : 'Reintentar'}
            </Button>
          }
        />
      ) : null}

      {appearanceQuery.data ? (
        <AppearanceForm
          key={tenantId}
          tenantId={tenantId}
          initialAppearance={normalizeAppearance(appearanceQuery.data)}
        />
      ) : null}
    </div>
  )
}

function AppearanceForm({
  tenantId,
  initialAppearance,
}: {
  tenantId: string
  initialAppearance: TenantAppearance
}) {
  const queryClient = useQueryClient()
  const [serverMessage, setServerMessage] = useState<string>()
  const [savedAppearance, setSavedAppearance] = useState(initialAppearance)
  const form = useForm<AppearanceFormValues>({
    resolver: zodResolver(appearanceFormSchema),
    defaultValues: { brandColor: initialAppearance.brandColor, ctaColor: initialAppearance.ctaColor },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const mutation = useMutation({
    mutationFn: updateSettingsRequest,
    onSuccess: async (settings) => {
      const appearance = normalizeAppearance({
        brandColor: settings.brandColor,
        ctaColor: settings.ctaColor,
      })

      form.reset(appearance)
      setSavedAppearance(appearance)
      queryClient.setQueryData(queryKeys.settingsAppearance(tenantId), appearance)
      applyAppearanceTheme(appearance)
      cacheTenantAppearance(tenantId, appearance)
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
    },
  })
  const { isDirty } = form.formState
  useUnsavedChangesGuard(isDirty)
  const [brandColor, ctaColor] = useWatch({ control: form.control, name: ['brandColor', 'ctaColor'] })
  const normalizedBrand = normalizeHexColor(brandColor)
  const normalizedCta = normalizeHexColor(ctaColor)
  const externalChangeAvailable =
    initialAppearance.brandColor !== savedAppearance.brandColor ||
    initialAppearance.ctaColor !== savedAppearance.ctaColor
  const hasChanges =
    normalizedBrand !== savedAppearance.brandColor || normalizedCta !== savedAppearance.ctaColor
  const preview: TenantAppearance = {
    brandColor: normalizedBrand ?? DEFAULT_APPEARANCE.brandColor,
    ctaColor: normalizedCta ?? DEFAULT_APPEARANCE.ctaColor,
  }

  const onValid = async (values: AppearanceFormValues) => {
    if (mutation.isPending) return
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync({
        brandColor: normalizeHexColor(values.brandColor) ?? values.brandColor,
        ctaColor: normalizeHexColor(values.ctaColor) ?? values.ctaColor,
      })
    } catch (error) {
      setServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  }

  const restoreDefaults = () => {
    form.setValue('brandColor', DEFAULT_APPEARANCE.brandColor, { shouldDirty: true, shouldValidate: true })
    form.setValue('ctaColor', DEFAULT_APPEARANCE.ctaColor, { shouldDirty: true, shouldValidate: true })
    mutation.reset()
    setServerMessage(undefined)
  }

  const loadCurrentAppearance = () => {
    form.reset({ brandColor: initialAppearance.brandColor, ctaColor: initialAppearance.ctaColor })
    setSavedAppearance(initialAppearance)
    mutation.reset()
    setServerMessage(undefined)
  }

  return (
    <Form {...form}>
      <form
        id={FORM_ID}
        noValidate
        className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.7fr)]"
        onSubmit={formSubmitHandler(form, onValid)}
      >
        <PageSurface className="space-y-5">
          {externalChangeAvailable ? (
            <div className="rounded-control border border-info/30 bg-info/5 p-3 text-sm">
              <p className="font-medium">La apariencia ha cambiado en otra sesión.</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Carga la configuración actual antes de seguir editando para evitar sobrescribirla.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={loadCurrentAppearance}
              >
                Cargar configuración actual
              </Button>
            </div>
          ) : null}
          <ColorField
            name="brandColor"
            label="Color de marca"
            description="Identifica al taller en el logotipo, avatar y elementos de marca."
            onEdit={() => mutation.reset()}
          />
          <ColorField
            name="ctaColor"
            label="Color de acciones"
            description="Se aplica a botones principales, selecciones y gráficos destacados."
            onEdit={() => mutation.reset()}
          />

          <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center">
            <Button
              type="submit"
              disabled={mutation.isPending || !hasChanges || externalChangeAvailable}
            >
              {mutation.isPending ? 'Guardando...' : 'Guardar cambios'}
            </Button>
            <Button type="button" variant="outline" onClick={restoreDefaults}>
              <RotateCcw aria-hidden="true" />
              Restaurar valores predeterminados
            </Button>
          </div>

          {mutation.isSuccess && !hasChanges ? (
            <p role="status" className="text-sm text-success">
              Apariencia actualizada para todo el taller.
            </p>
          ) : null}
          {serverMessage ? (
            <p role="alert" className="text-sm text-destructive">
              {serverMessage}
            </p>
          ) : null}
        </PageSurface>

        <PageSurface className="space-y-4 self-start" aria-label="Vista previa de apariencia">
          <div>
            <p className="text-sm font-semibold">Vista previa</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Los cambios se aplicarán a la aplicación después de guardarlos.
            </p>
          </div>

          <div className="rounded-surface border bg-background p-4 shadow-card">
            <div className="flex items-center gap-3">
              <span
                className="flex size-10 items-center justify-center rounded-control text-sm font-bold"
                style={{
                  backgroundColor: preview.brandColor,
                  color: getContrastingForeground(preview.brandColor),
                }}
              >
                GT
              </span>
              <div>
                <p className="text-sm font-semibold">Gestión Taller</p>
                <p className="text-xs text-muted-foreground">Identidad de marca</p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t pt-4">
              <div>
                <p className="text-sm font-medium">Orden preparada</p>
                <p className="text-xs text-muted-foreground">Acción principal</p>
              </div>
              <span
                className="inline-flex min-h-11 items-center rounded-control px-4 text-sm font-medium shadow-control lg:min-h-[30px] lg:px-3"
                style={{
                  backgroundColor: preview.ctaColor,
                  color: getContrastingForeground(preview.ctaColor),
                }}
              >
                Nueva OT
              </span>
            </div>

            <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-end gap-4 border-t pt-4">
              <span
                className="rounded-control px-3 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: preview.ctaColor,
                  color: getContrastingForeground(preview.ctaColor),
                }}
              >
                Vista activa
              </span>
              <div aria-label="Ejemplo de gráfico" className="flex h-12 items-end gap-1.5">
                {[45, 75, 58, 100].map((height) => (
                  <span
                    key={height}
                    className="min-w-0 flex-1 rounded-t-sm"
                    style={{ backgroundColor: preview.ctaColor, height: `${height}%` }}
                  />
                ))}
              </div>
            </div>
          </div>
        </PageSurface>
      </form>
    </Form>
  )
}

function ColorField({
  name,
  label,
  description,
  onEdit,
}: {
  name: 'brandColor' | 'ctaColor'
  label: string
  description: string
  onEdit: () => void
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => {
        const pickerValue = normalizeHexColor(field.value) ?? DEFAULT_APPEARANCE.ctaColor
        const change = (value: string) => {
          field.onChange(value.toUpperCase())
          onEdit()
        }
        return (
          <FormItem className="space-y-2">
            <div className="space-y-1">
              <FormLabel>{label}</FormLabel>
              <FormDescription>{description}</FormDescription>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={pickerValue}
                onChange={(event) => change(event.target.value)}
                aria-label={`Seleccionar ${label.toLocaleLowerCase('es')}`}
                className="h-11 w-14 cursor-pointer rounded-control border border-input bg-background p-1 shadow-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-[30px]"
              />
              <FormControl>
                <Input
                  name={field.name}
                  ref={field.ref}
                  value={field.value}
                  onChange={(event) => change(event.target.value)}
                  onBlur={field.onBlur}
                  autoComplete="off"
                  maxLength={7}
                  placeholder="#2575FF"
                  spellCheck={false}
                  className="max-w-40 font-mono uppercase"
                />
              </FormControl>
            </div>
            <FormMessage />
          </FormItem>
        )
      }}
    />
  )
}
