import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Copy, ExternalLink, Monitor, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { getSettingsRequest, updateSettingsRequest } from '@/features/settings/api/settings-api'
import {
  createDisplayScreenRequest,
  getDisplayScreensRequest,
  regenerateDisplayScreenRequest,
  revokeDisplayScreenRequest,
  tvUrlFor,
  updateDisplayScreenRequest,
} from '@/features/tv/api/tv-api'
import { TV_SIZE_TIERS, tierForInches, tierLabel } from '@/features/tv/lib/tv-size'
import { displayScreenFormSchema, type DisplayScreenFormValues } from '@/features/tv/model/display-screen-form-schema'
import { DISPLAY_SCREEN_LIMITS } from '@/features/tv/model/limits'
import type { DisplayScreen, DisplayScreenTheme } from '@/features/tv/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { formatRelativeDateTime } from '@/shared/lib/date-time'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const SCREENS_KEY = ['display-screens'] as const

/** Pulgadas de una pantalla: se guarda al salir del campo o con Intro. */
function ScreenSizeField({
  screen,
  disabled,
  onSave,
}: {
  screen: DisplayScreen
  disabled: boolean
  onSave: (sizeInches: number | null) => void
}) {
  const [value, setValue] = useState(screen.sizeInches ? String(screen.sizeInches) : '')
  const parsed = value.trim() === '' ? null : Number(value)
  const valid = parsed === null || (Number.isInteger(parsed) && parsed >= 20 && parsed <= 120)
  const tier = tierForInches(valid ? parsed : screen.sizeInches)
  const commit = () => {
    if (valid && parsed !== (screen.sizeInches ?? null)) onSave(parsed)
  }
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Tamaño</span>
      <Input
        type="number"
        inputMode="numeric"
        min={20}
        max={120}
        placeholder="32"
        className="w-20"
        aria-label={`Pulgadas de ${screen.name}`}
        aria-invalid={!valid}
        value={value}
        disabled={disabled}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          }
        }}
      />
      <span className={valid ? 'text-muted-foreground' : 'text-destructive'}>
        {valid ? `pulgadas · ${tier.columns}×${tier.rows} tarjetas` : 'entre 20 y 120'}
      </span>
    </label>
  )
}

/** Ajustes → Pantallas TV: enlaces de solo lectura para la TV del taller. */
export function DisplayScreensManager() {
  const { confirm } = useAppAlert()
  const [revealed, setRevealed] = useState<DisplayScreen | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const createForm = useForm<DisplayScreenFormValues>({
    resolver: zodResolver(displayScreenFormSchema),
    defaultValues: { name: 'TV del taller' },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const screensQuery = useQuery({ queryKey: SCREENS_KEY, queryFn: getDisplayScreensRequest })
  const settingsQuery = useQuery({ queryKey: queryKeys.settings, queryFn: getSettingsRequest })
  const invalidate = () => queryClient.invalidateQueries({ queryKey: SCREENS_KEY })
  const create = useMutation({ mutationFn: createDisplayScreenRequest, onSuccess: invalidate })
  const regenerate = useMutation({ mutationFn: regenerateDisplayScreenRequest, onSuccess: invalidate })
  const revoke = useMutation({ mutationFn: revokeDisplayScreenRequest, onSuccess: invalidate })
  const update = useMutation({
    mutationFn: ({ id, ...payload }: { id: string; theme?: DisplayScreenTheme; sizeInches?: number | null }) =>
      updateDisplayScreenRequest(id, payload),
    onSuccess: invalidate,
  })
  const settingsMutation = useMutation({
    mutationFn: (payload: { tvShowCustomerName?: boolean; tvRotationSeconds?: number }) => updateSettingsRequest(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
  })

  async function run<T>(action: () => Promise<T>) {
    setError(null)
    try {
      return await action()
    } catch (nextError) {
      setError(getErrorMessage(nextError))
      return null
    }
  }

  const onCreate = formSubmitHandler(createForm, async (values) => {
    if (create.isPending) return
    setError(null)
    try {
      const screen = await create.mutateAsync(values.name)
      setCopied(false)
      setRevealed(screen)
    } catch (nextError) {
      setError(applyServerErrors(createForm, nextError) ?? null)
      void focusFirstError(document.getElementById('create-screen-form'))
    }
  })

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const screens = screensQuery.data ?? []
  const revealedUrl = revealed?.token ? tvUrlFor(revealed.token) : null

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Pantallas TV</h2>
        <p className="text-sm text-muted-foreground">
          Una TV (por ejemplo con una Raspberry Pi en modo kiosco) muestra los vehículos del día, sus trabajos pendientes, urgencias y
          horas de entrega. Funciona con un enlace propio: no necesita iniciar sesión y no caduca.
        </p>
      </header>

      <Form {...createForm}>
        <form id="create-screen-form" noValidate onSubmit={onCreate} className="flex max-w-lg items-start gap-2">
          <TextFormField
            name="name"
            label={<span className="sr-only">Nombre de la pantalla</span>}
            max={DISPLAY_SCREEN_LIMITS.name}
            className="min-w-0 flex-1"
          />
          <Button type="submit" disabled={create.isPending} className="shrink-0 gap-1.5">
            <Plus className="h-4 w-4" /> Crear enlace
          </Button>
        </form>
      </Form>

      {revealedUrl ? (
        <div className="space-y-2 rounded-surface border border-primary/30 bg-primary/5 p-4">
          <p className="text-sm font-medium">Enlace de “{revealed?.name}” (cópialo ahora: no se volverá a mostrar)</p>
          <div className="flex flex-wrap gap-2">
            <Input readOnly value={revealedUrl} className="min-w-0 flex-1 font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
            <Button type="button" variant="outline" className="gap-1.5" onClick={() => void copy(revealedUrl)}>
              <Copy className="h-4 w-4" /> {copied ? 'Copiado' : 'Copiar'}
            </Button>
            <Button type="button" variant="outline" className="gap-1.5" asChild>
              <a href={revealedUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="h-4 w-4" /> Abrir
              </a>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            En la Raspberry: abre Chromium en modo kiosco con este enlace (por ejemplo <code>chromium-browser --kiosk URL</code>).
            La pantalla se actualiza sola, cambia de día a medianoche y rota páginas si hay muchos vehículos.
          </p>
        </div>
      ) : null}

      {error ? <ErrorState message={error} /> : null}
      {screensQuery.isLoading ? <LoadingState label="Cargando pantallas…" /> : null}
      {screensQuery.data && screens.length === 0 ? (
        <EmptyState title="Sin pantallas" subtitle="Crea un enlace para la TV del taller." />
      ) : null}
      {screens.length > 0 ? (
        <ul className="divide-y rounded-surface border bg-card">
          {screens.map((screen) => (
            <li key={screen.id} className="flex flex-wrap items-center gap-3 p-3">
              <Monitor className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{screen.name}</p>
                <p className="text-xs text-muted-foreground">
                  …{screen.tokenPreview} ·{' '}
                  {screen.revokedAt
                    ? 'revocada'
                    : screen.lastSeenAt
                      ? `última conexión ${formatRelativeDateTime(screen.lastSeenAt)}`
                      : 'aún no se ha conectado'}
                </p>
              </div>
              {!screen.revokedAt ? (
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Tema</span>
                  <Select
                    className="w-32"
                    aria-label={`Tema de ${screen.name}`}
                    value={screen.theme}
                    disabled={update.isPending}
                    onChange={(event) =>
                      void run(() => update.mutateAsync({ id: screen.id, theme: event.target.value as DisplayScreenTheme }))
                    }
                  >
                    <option value="DARK">Oscuro</option>
                    <option value="LIGHT">Claro</option>
                  </Select>
                </label>
              ) : null}
              {!screen.revokedAt ? (
                <ScreenSizeField
                  key={`${screen.id}:${screen.sizeInches ?? ''}`}
                  screen={screen}
                  disabled={update.isPending}
                  onSave={(sizeInches) => void run(() => update.mutateAsync({ id: screen.id, sizeInches }))}
                />
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={regenerate.isPending}
                onClick={async () => {
                  const accepted = await confirm({
                    tone: 'warning',
                    title: 'Generar un enlace nuevo',
                    description: 'El enlace anterior dejará de funcionar en la TV.',
                    confirmAction: { label: 'Generar' },
                  })
                  if (!accepted) return
                  const result = await run(() => regenerate.mutateAsync(screen.id))
                  if (result) {
                    setCopied(false)
                    setRevealed(result)
                  }
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Nuevo enlace
              </Button>
              {!screen.revokedAt ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 text-destructive"
                  onClick={async () => {
                    const accepted = await confirm({
                      tone: 'danger',
                      title: 'Revocar pantalla',
                      description: 'La TV dejará de mostrar datos.',
                      confirmAction: { label: 'Revocar', variant: 'destructive' },
                    })
                    if (accepted) await run(() => revoke.mutateAsync(screen.id))
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Revocar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {screens.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          El tamaño decide cuántas tarjetas caben en cada página, siempre con letra legible a 3-4 metros:{' '}
          {TV_SIZE_TIERS.map((tier) => `${tierLabel(tier)} ${tier.columns}×${tier.rows}`).join(' · ')}. Sin tamaño, como una de 32".
        </p>
      ) : null}

      {settingsQuery.data ? (
        <section className="space-y-3 rounded-surface border bg-card p-4">
          <h3 className="text-sm font-semibold">Qué muestra la TV</h3>
          <label className="flex items-start justify-between gap-4">
            <span>
              <span className="block text-sm">Mostrar el nombre del cliente</span>
              <span className="block text-xs text-muted-foreground">Desactívalo si la TV está a la vista de otros clientes.</span>
            </span>
            <Switch
              checked={settingsQuery.data.tvShowCustomerName}
              disabled={settingsMutation.isPending}
              onCheckedChange={(tvShowCustomerName) => settingsMutation.mutate({ tvShowCustomerName })}
            />
          </label>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="tvRotationSeconds" className="text-sm font-normal">
              Cambiar de página cada
            </Label>
            <Select
              id="tvRotationSeconds"
              className="w-40"
              value={settingsQuery.data.tvRotationSeconds}
              onChange={(event) => settingsMutation.mutate({ tvRotationSeconds: Number(event.target.value) })}
            >
              {[10, 15, 20, 30, 45, 60].map((value) => (
                <option key={value} value={value}>
                  {value} segundos
                </option>
              ))}
            </Select>
          </div>
        </section>
      ) : null}
    </div>
  )
}
