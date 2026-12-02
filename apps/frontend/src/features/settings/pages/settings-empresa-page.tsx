import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { getSettingsRequest, updateSettingsRequest } from '@/features/settings/api/settings-api'
import type { UpdateCompanySettingsDto } from '@/features/settings/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'

function FormField({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={`space-y-1 ${className ?? ''}`}>
      <Label className="text-sm font-medium">{label}</Label>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {children}
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="col-span-full text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </h3>
  )
}

export function SettingsEmpresaPage() {
  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: getSettingsRequest,
  })

  const settingsMutation = useMutation({
    mutationFn: (payload: UpdateCompanySettingsDto) => updateSettingsRequest(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
      await queryClient.invalidateQueries({ queryKey: queryKeys.laborDefaults })
    },
  })

  const s = settingsQuery.data

  const [companyName, setCompanyName] = useState('')
  const [companyCif, setCompanyCif] = useState('')
  const [companyAddress, setCompanyAddress] = useState('')
  const [companyCity, setCompanyCity] = useState('')
  const [companyPostalCode, setCompanyPostalCode] = useState('')
  const [companyProvince, setCompanyProvince] = useState('')
  const [companyPhone, setCompanyPhone] = useState('')
  const [companyEmail, setCompanyEmail] = useState('')
  const [companyLogoUrl, setCompanyLogoUrl] = useState('')
  const [defaultIvaPercent, setDefaultIvaPercent] = useState('21')
  const [defaultLaborRate, setDefaultLaborRate] = useState('')
  const [invoiceFooterText, setInvoiceFooterText] = useState('')

  useEffect(() => {
    if (!s) return
    setCompanyName(s.companyName ?? '')
    setCompanyCif(s.companyCif ?? '')
    setCompanyAddress(s.companyAddress ?? '')
    setCompanyCity(s.companyCity ?? '')
    setCompanyPostalCode(s.companyPostalCode ?? '')
    setCompanyProvince(s.companyProvince ?? '')
    setCompanyPhone(s.companyPhone ?? '')
    setCompanyEmail(s.companyEmail ?? '')
    setCompanyLogoUrl(s.companyLogoUrl ?? '')
    setDefaultIvaPercent(s.defaultIvaPercent ? String(parseFloat(s.defaultIvaPercent)) : '21')
    setDefaultLaborRate(s.defaultLaborRate ? String(parseFloat(s.defaultLaborRate)) : '')
    setInvoiceFooterText(s.invoiceFooterText ?? '')
  }, [s])

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    settingsMutation.mutate({
      companyName: companyName || undefined,
      companyCif: companyCif || undefined,
      companyAddress: companyAddress || undefined,
      companyCity: companyCity || undefined,
      companyPostalCode: companyPostalCode || undefined,
      companyProvince: companyProvince || undefined,
      companyPhone: companyPhone || undefined,
      companyEmail: companyEmail || undefined,
      companyLogoUrl: companyLogoUrl || undefined,
      defaultIvaPercent: defaultIvaPercent ? parseFloat(defaultIvaPercent) : undefined,
      defaultLaborRate: defaultLaborRate.trim() ? parseFloat(defaultLaborRate.replace(',', '.')) : null,
      invoiceFooterText: invoiceFooterText || undefined,
    })
  }

  return (
    <div className="space-y-4">
      <header className="space-y-1 rounded-surface border bg-card p-5 shadow-card">
        <h2 className="text-lg font-semibold">Datos de empresa</h2>
        <p className="text-sm text-muted-foreground">
          Información fiscal y de contacto que aparecerá en órdenes de reparación y facturas.
        </p>
      </header>

      <div className="rounded-surface border bg-card p-5 shadow-card">
        {settingsQuery.isLoading ? <LoadingState label="Cargando ajustes..." /> : null}
        {settingsQuery.error ? <ErrorState message={settingsQuery.error.message} /> : null}

        {settingsQuery.data ? (
          <form className="grid gap-4 md:grid-cols-2" onSubmit={handleSubmit}>
            <SectionTitle>Identificación fiscal</SectionTitle>

            <FormField label="Razón social">
              <Input
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Taller Mecánico S.L."
              />
            </FormField>

            <FormField label="CIF / NIF">
              <Input
                value={companyCif}
                onChange={(e) => setCompanyCif(e.target.value)}
                placeholder="B12345678"
              />
            </FormField>

            <SectionTitle>Dirección</SectionTitle>

            <FormField label="Dirección" className="md:col-span-2">
              <Input
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                placeholder="Calle, número..."
              />
            </FormField>

            <FormField label="Ciudad">
              <Input
                value={companyCity}
                onChange={(e) => setCompanyCity(e.target.value)}
                placeholder="Madrid"
              />
            </FormField>

            <FormField label="Código postal">
              <Input
                value={companyPostalCode}
                onChange={(e) => setCompanyPostalCode(e.target.value)}
                placeholder="28001"
              />
            </FormField>

            <FormField label="Provincia" className="md:col-span-2">
              <Input
                value={companyProvince}
                onChange={(e) => setCompanyProvince(e.target.value)}
                placeholder="Madrid"
              />
            </FormField>

            <SectionTitle>Contacto</SectionTitle>

            <FormField label="Teléfono">
              <Input
                value={companyPhone}
                onChange={(e) => setCompanyPhone(e.target.value)}
                placeholder="91 000 00 00"
              />
            </FormField>

            <FormField label="Email">
              <Input
                type="email"
                value={companyEmail}
                onChange={(e) => setCompanyEmail(e.target.value)}
                placeholder="info@taller.com"
              />
            </FormField>

            <SectionTitle>Facturación</SectionTitle>

            <FormField
              label="IVA por defecto (%)"
              hint="Tipo impositivo general. Se puede cambiar por línea en la factura."
            >
              <Input
                type="number"
                min={0}
                max={100}
                step={0.01}
                value={defaultIvaPercent}
                onChange={(e) => setDefaultIvaPercent(e.target.value)}
                placeholder="21"
              />
            </FormField>

            <FormField
              label="Tarifa de mano de obra por defecto (€/h)"
              hint="Opcional. Se propone al apuntar mano de obra, a mano o con el asistente. Déjalo vacío si no quieres tarifa por defecto."
            >
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                max={9999.99}
                step={0.01}
                value={defaultLaborRate}
                onChange={(e) => setDefaultLaborRate(e.target.value)}
                placeholder="45"
              />
            </FormField>

            <FormField
              label="URL del logotipo"
              hint="URL pública de la imagen que aparecerá en los documentos."
            >
              <Input
                value={companyLogoUrl}
                onChange={(e) => setCompanyLogoUrl(e.target.value)}
                placeholder="https://..."
              />
            </FormField>

            <FormField
              label="Pie de factura"
              hint="Texto legal que aparecerá al pie de las facturas y órdenes."
              className="md:col-span-2"
            >
              <Textarea
                value={invoiceFooterText}
                onChange={(e) => setInvoiceFooterText(e.target.value)}
                placeholder="Registro mercantil de Madrid, tomo XX, folio XX..."
                rows={3}
                className="resize-none"
              />
            </FormField>

            <div className="md:col-span-2 flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <Button type="submit" disabled={settingsMutation.isPending}>
                  {settingsMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
                </Button>
                {settingsMutation.isSuccess ? (
                  <span className="text-sm text-success">Cambios guardados</span>
                ) : null}
              </div>
              {settingsMutation.error ? (
                <p className="text-sm text-destructive">{settingsMutation.error.message}</p>
              ) : null}
            </div>
          </form>
        ) : null}
      </div>
    </div>
  )
}
