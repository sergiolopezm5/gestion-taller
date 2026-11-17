import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import type { TenantAppearance } from '@/features/settings/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { PageSurface } from '@/shared/ui/page-surface'
import { ErrorState, LoadingState } from '@/shared/ui/states'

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
  const [brandColor, setBrandColor] = useState(initialAppearance.brandColor)
  const [ctaColor, setCtaColor] = useState(initialAppearance.ctaColor)
  const [savedAppearance, setSavedAppearance] = useState(initialAppearance)
  const mutation = useMutation({
    mutationFn: updateSettingsRequest,
    onSuccess: async (settings) => {
      const appearance = normalizeAppearance({
        brandColor: settings.brandColor,
        ctaColor: settings.ctaColor,
      })

      setBrandColor(appearance.brandColor)
      setCtaColor(appearance.ctaColor)
      setSavedAppearance(appearance)
      queryClient.setQueryData(queryKeys.settingsAppearance(tenantId), appearance)
      applyAppearanceTheme(appearance)
      cacheTenantAppearance(tenantId, appearance)
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
    },
  })
  const normalizedBrand = normalizeHexColor(brandColor)
  const normalizedCta = normalizeHexColor(ctaColor)
  const brandError = normalizedBrand ? null : 'Introduce un color HEX válido, por ejemplo #2575FF.'
  const ctaError = normalizedCta ? null : 'Introduce un color HEX válido, por ejemplo #2575FF.'
  const externalChangeAvailable =
    initialAppearance.brandColor !== savedAppearance.brandColor ||
    initialAppearance.ctaColor !== savedAppearance.ctaColor
  const hasChanges =
    normalizedBrand !== savedAppearance.brandColor || normalizedCta !== savedAppearance.ctaColor
  const preview: TenantAppearance = {
    brandColor: normalizedBrand ?? DEFAULT_APPEARANCE.brandColor,
    ctaColor: normalizedCta ?? DEFAULT_APPEARANCE.ctaColor,
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!normalizedBrand || !normalizedCta) return

    mutation.mutate({
      brandColor: normalizedBrand,
      ctaColor: normalizedCta,
    })
  }

  const restoreDefaults = () => {
    setBrandColor(DEFAULT_APPEARANCE.brandColor)
    setCtaColor(DEFAULT_APPEARANCE.ctaColor)
    mutation.reset()
  }

  const loadCurrentAppearance = () => {
    setBrandColor(initialAppearance.brandColor)
    setCtaColor(initialAppearance.ctaColor)
    setSavedAppearance(initialAppearance)
    mutation.reset()
  }

  return (
    <form
      className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.7fr)]"
      onSubmit={handleSubmit}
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
          id="brand-color"
          label="Color de marca"
          description="Identifica al taller en el logotipo, avatar y elementos de marca."
          value={brandColor}
          error={brandError}
          onChange={(value) => {
            setBrandColor(value.toUpperCase())
            mutation.reset()
          }}
        />
        <ColorField
          id="cta-color"
          label="Color de acciones"
          description="Se aplica a botones principales, selecciones y gráficos destacados."
          value={ctaColor}
          error={ctaError}
          onChange={(value) => {
            setCtaColor(value.toUpperCase())
            mutation.reset()
          }}
        />

        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center">
          <Button
            type="submit"
            disabled={
              Boolean(brandError || ctaError) ||
              mutation.isPending ||
              !hasChanges ||
              externalChangeAvailable
            }
          >
            {mutation.isPending ? 'Guardando...' : 'Guardar cambios'}
          </Button>
          <Button type="button" variant="outline" onClick={restoreDefaults}>
            <RotateCcw aria-hidden="true" />
            Restaurar valores predeterminados
          </Button>
        </div>

        {mutation.isSuccess && !hasChanges ? (
          <p role="status" className="text-sm text-emerald-700">
            Apariencia actualizada para todo el taller.
          </p>
        ) : null}
        {mutation.error ? (
          <p role="alert" className="text-sm text-destructive">
            No hemos podido guardar la apariencia. Inténtalo de nuevo.
          </p>
        ) : null}
      </PageSurface>

      <PageSurface className="space-y-4 self-start" aria-label="Vista previa de apariencia">
        <div>
          <p className="text-[13px] font-semibold">Vista previa</p>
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
  )
}

function ColorField({
  id,
  label,
  description,
  value,
  error,
  onChange,
}: {
  id: string
  label: string
  description: string
  value: string
  error: string | null
  onChange: (value: string) => void
}) {
  const descriptionId = `${id}-description`
  const errorId = `${id}-error`
  const pickerValue = normalizeHexColor(value) ?? DEFAULT_APPEARANCE.ctaColor

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label htmlFor={id}>{label}</Label>
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {description}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={pickerValue}
          onChange={(event) => onChange(event.target.value)}
          aria-label={`Seleccionar ${label.toLocaleLowerCase('es')}`}
          className="h-11 w-14 cursor-pointer rounded-control border border-input bg-background p-1 shadow-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-[30px]"
        />
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={`${descriptionId}${error ? ` ${errorId}` : ''}`}
          aria-invalid={Boolean(error)}
          autoComplete="off"
          maxLength={7}
          placeholder="#2575FF"
          spellCheck={false}
          className="max-w-40 font-mono uppercase"
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
