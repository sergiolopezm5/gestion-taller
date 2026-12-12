import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { ImageIcon } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  deleteLogoRequest,
  updateBrandingRequest,
  uploadLogoRequest,
} from '@/features/settings/api/settings-api'
import { useTenantBranding } from '@/features/settings/hooks/use-tenant-branding'
import { SETTINGS_LIMITS } from '@/features/settings/model/limits'
import { shortNameFormSchema, type ShortNameFormValues } from '@/features/settings/model/short-name-form-schema'
import { useAuth } from '@/features/auth/model/auth-store'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import {
  LOGO_ACCEPTED_TYPES,
  SHORT_NAME_MAX_LENGTH,
  normalizeShortName,
  validateLogoFile,
} from '@/shared/lib/app-branding'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { useToast } from '@/shared/ui/use-toast'

const SHORT_NAME_FORM_ID = 'company-short-name-form'

/** Logo del taller y nombre corto de la app (Ajustes > Empresa). */
export function CompanyLogoCard() {
  const { user } = useAuth()
  const tenantId = user?.tenantId ?? ''
  const { branding, logoUrl } = useTenantBranding()
  const { confirm } = useAppAlert()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)

  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const [shortNameMessage, setShortNameMessage] = useState<string>()

  // La vista previa se crea al elegir el archivo (no en un efecto) y se libera al cambiarlo o salir.
  const previewRef = useRef<string | null>(null)
  const setPreview = (next: File | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = next ? URL.createObjectURL(next) : null
    setPreviewUrl(previewRef.current)
  }
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    },
    [],
  )

  const savedShortName = branding?.appShortName ?? ''
  const shortNameForm = useForm<ShortNameFormValues>({
    resolver: zodResolver(shortNameFormSchema),
    defaultValues: { shortName: savedShortName },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  useEffect(() => {
    shortNameForm.reset({ shortName: savedShortName }, { keepDirtyValues: true })
  }, [savedShortName, shortNameForm])
  const shortName = useWatch({ control: shortNameForm.control, name: 'shortName' })

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.settingsAppearance(tenantId) })

  const resetFile = () => {
    setFile(null)
    setPreview(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const uploadMutation = useMutation({
    mutationFn: (selected: File) => uploadLogoRequest(selected),
    onSuccess: async () => {
      resetFile()
      await invalidate()
      toast({ title: 'Logo actualizado', tone: 'success' })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteLogoRequest,
    onSuccess: async () => {
      await invalidate()
      toast({ title: 'Logo quitado', tone: 'success' })
    },
  })

  const brandingMutation = useMutation({
    mutationFn: (value: string | null) => updateBrandingRequest({ appShortName: value }),
    onSuccess: async () => {
      await invalidate()
      toast({ title: 'Nombre corto guardado', tone: 'success' })
    },
  })

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null
    uploadMutation.reset()
    if (!selected) {
      resetFile()
      setFileError(null)
      return
    }
    const problem = validateLogoFile(selected)
    setFileError(problem)
    if (problem) {
      resetFile()
      return
    }
    setFile(selected)
    setPreview(selected)
  }

  const handleRemove = async () => {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Quitar el logo',
      description: 'La app y la TV volverán a mostrar el icono por defecto.',
      confirmAction: { label: 'Quitar logo', variant: 'destructive' },
    })
    if (accepted) deleteMutation.mutate()
  }

  const onShortNameValid = async (values: ShortNameFormValues) => {
    if (brandingMutation.isPending) return
    setShortNameMessage(undefined)
    try {
      await brandingMutation.mutateAsync(normalizeShortName(values.shortName))
    } catch (error) {
      setShortNameMessage(applyServerErrors(shortNameForm, error, { appShortName: 'shortName' }))
      void focusFirstError(document.getElementById(SHORT_NAME_FORM_ID))
    }
  }

  const shortNameChanged = (normalizeShortName(shortName) ?? '') !== savedShortName
  const placeholder = Array.from(branding?.appName ?? 'Gestión Taller')
    .slice(0, SHORT_NAME_MAX_LENGTH)
    .join('')
    .trim()

  const savedLogoUrl = logoUrl && logoUrl !== brokenUrl ? logoUrl : null
  const shownUrl = previewUrl ?? savedLogoUrl
  const busy = uploadMutation.isPending || deleteMutation.isPending

  return (
    <section className="space-y-4 rounded-surface border bg-card p-5 shadow-card">
      <div className="space-y-1">
        <h3 className="text-base font-semibold">Logo y app</h3>
        <p className="text-sm text-muted-foreground">
          El logo aparece en la barra de la app y en la cabecera de la TV. Usa una imagen cuadrada PNG, JPEG o
          WebP, de 128 a 4096 píxeles por lado y hasta 2 MB.
        </p>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-surface border bg-muted/40">
          {shownUrl ? (
            <img
              src={shownUrl}
              alt={previewUrl ? 'Vista previa del logo elegido' : 'Logo actual del taller'}
              className="h-full w-full object-contain"
              onError={() => {
                if (!previewUrl) setBrokenUrl(shownUrl)
              }}
            />
          ) : (
            <ImageIcon className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="company-logo-file" className="text-sm font-medium">
            Archivo del logo
          </Label>
          <Input
            id="company-logo-file"
            ref={inputRef}
            type="file"
            accept={LOGO_ACCEPTED_TYPES.join(',')}
            onChange={handleFileChange}
            disabled={busy}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={!file || busy} onClick={() => file && uploadMutation.mutate(file)}>
              {uploadMutation.isPending ? 'Subiendo...' : 'Subir logo'}
            </Button>
            {branding?.hasLogo ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => void handleRemove()}>
                {deleteMutation.isPending ? 'Quitando...' : 'Quitar logo'}
              </Button>
            ) : null}
          </div>
          {fileError ? <p className="text-sm text-destructive">{fileError}</p> : null}
          {uploadMutation.error ? (
            <p className="text-sm text-destructive">{getErrorMessage(uploadMutation.error)}</p>
          ) : null}
          {deleteMutation.error ? (
            <p className="text-sm text-destructive">{getErrorMessage(deleteMutation.error)}</p>
          ) : null}
        </div>
      </div>

      <Form {...shortNameForm}>
        <form
          id={SHORT_NAME_FORM_ID}
          noValidate
          className="max-w-sm space-y-1"
          onSubmit={formSubmitHandler(shortNameForm, onShortNameValid)}
        >
          <div className="flex items-start gap-2">
            <TextFormField
              name="shortName"
              label="Nombre corto de la app"
              description="Es el nombre que sale bajo el icono del móvil."
              max={SETTINGS_LIMITS.shortName}
              placeholder={placeholder}
              className="min-w-0 flex-1"
            />
            <Button
              type="submit"
              className="mt-auto self-start"
              disabled={!shortNameChanged || brandingMutation.isPending}
            >
              {brandingMutation.isPending ? 'Guardando...' : 'Guardar nombre'}
            </Button>
          </div>
          {shortNameMessage ? (
            <p role="alert" className="text-sm text-destructive">
              {shortNameMessage}
            </p>
          ) : null}
        </form>
      </Form>
    </section>
  )
}
