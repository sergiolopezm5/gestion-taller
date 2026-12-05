import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ImageIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  deleteLogoRequest,
  updateBrandingRequest,
  uploadLogoRequest,
} from '@/features/settings/api/settings-api'
import { useTenantBranding } from '@/features/settings/hooks/use-tenant-branding'
import { useAuth } from '@/features/auth/model/auth-store'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import {
  LOGO_ACCEPTED_TYPES,
  SHORT_NAME_MAX_LENGTH,
  normalizeShortName,
  validateLogoFile,
  validateShortName,
} from '@/shared/lib/app-branding'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { useToast } from '@/shared/ui/use-toast'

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
  const [shortName, setShortName] = useState('')

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const savedShortName = branding?.appShortName ?? ''
  useEffect(() => {
    setShortName(savedShortName)
  }, [savedShortName])

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.settingsAppearance(tenantId) })

  const resetFile = () => {
    setFile(null)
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

  const shortNameError = validateShortName(shortName)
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
            <p className="text-sm text-destructive">{uploadMutation.error.message}</p>
          ) : null}
          {deleteMutation.error ? (
            <p className="text-sm text-destructive">{deleteMutation.error.message}</p>
          ) : null}
        </div>
      </div>

      <form
        className="max-w-sm space-y-1"
        onSubmit={(event) => {
          event.preventDefault()
          if (shortNameError) return
          brandingMutation.mutate(normalizeShortName(shortName))
        }}
      >
        <Label htmlFor="company-app-short-name" className="text-sm font-medium">
          Nombre corto de la app
        </Label>
        <p className="text-xs text-muted-foreground">Es el nombre que sale bajo el icono del móvil.</p>
        <div className="flex gap-2">
          <Input
            id="company-app-short-name"
            value={shortName}
            onChange={(event) => {
              brandingMutation.reset()
              setShortName(event.target.value)
            }}
            placeholder={placeholder}
            aria-invalid={shortNameError ? true : undefined}
          />
          <Button
            type="submit"
            disabled={!shortNameChanged || Boolean(shortNameError) || brandingMutation.isPending}
          >
            {brandingMutation.isPending ? 'Guardando...' : 'Guardar nombre'}
          </Button>
        </div>
        {shortNameError ? <p className="text-sm text-destructive">{shortNameError}</p> : null}
        {brandingMutation.error ? (
          <p className="text-sm text-destructive">{brandingMutation.error.message}</p>
        ) : null}
      </form>
    </section>
  )
}
