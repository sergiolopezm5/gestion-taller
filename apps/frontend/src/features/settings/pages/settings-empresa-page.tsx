import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { getSettingsRequest, updateSettingsRequest } from '@/features/settings/api/settings-api'
import { CompanyLogoCard } from '@/features/settings/components/company-logo-card'
import { useUnsavedChangesGuard } from '@/features/settings/hooks/use-unsaved-changes-guard'
import {
  companySettingsFormSchema,
  companySettingsFormValues,
  companySettingsPayload,
  type CompanySettingsFormValues,
} from '@/features/settings/model/company-settings-form-schema'
import { SETTINGS_LIMITS as L } from '@/features/settings/model/limits'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { NumberFormField } from '@/shared/ui/number-form-field'
import { ErrorState, LoadingState } from '@/shared/ui/states'

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="col-span-full text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </h3>
  )
}

const FORM_ID = 'company-settings-form'

const EMPTY_VALUES: CompanySettingsFormValues = {
  companyName: '',
  companyCif: '',
  companyAddress: '',
  companyCity: '',
  companyPostalCode: '',
  companyProvince: '',
  companyPhone: '',
  companyEmail: '',
  defaultIvaPercent: '21',
  defaultLaborRate: '',
  invoiceFooterText: '',
}

export function SettingsEmpresaPage() {
  const [serverMessage, setServerMessage] = useState<string>()
  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: getSettingsRequest,
  })

  const form = useForm<CompanySettingsFormValues>({
    resolver: zodResolver(companySettingsFormSchema),
    defaultValues: EMPTY_VALUES,
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const settingsMutation = useMutation({
    mutationFn: updateSettingsRequest,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
      await queryClient.invalidateQueries({ queryKey: queryKeys.laborDefaults })
    },
  })

  const s = settingsQuery.data
  useEffect(() => {
    // Una recarga de los ajustes no pisa lo que se está escribiendo.
    if (s) form.reset(companySettingsFormValues(s), { keepDirtyValues: true })
  }, [s, form])

  useUnsavedChangesGuard(form.formState.isDirty)

  const onValid = async (values: CompanySettingsFormValues) => {
    if (settingsMutation.isPending) return
    setServerMessage(undefined)
    try {
      await settingsMutation.mutateAsync(companySettingsPayload(values))
      form.reset(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  }

  return (
    <div className="space-y-4">
      <header className="space-y-1 rounded-surface border bg-card p-5 shadow-card">
        <h2 className="text-lg font-semibold">Datos de empresa</h2>
        <p className="text-sm text-muted-foreground">
          Información fiscal y de contacto que aparecerá en órdenes de reparación y facturas.
        </p>
      </header>

      <CompanyLogoCard />

      <div className="rounded-surface border bg-card p-5 shadow-card">
        {settingsQuery.isLoading ? <LoadingState label="Cargando ajustes..." /> : null}
        {settingsQuery.error ? <ErrorState message={getErrorMessage(settingsQuery.error)} /> : null}

        {s ? (
          <Form {...form}>
            <form
              id={FORM_ID}
              noValidate
              className="grid gap-4 md:grid-cols-2"
              onSubmit={formSubmitHandler(form, onValid)}
            >
              <SectionTitle>Identificación fiscal</SectionTitle>

              <TextFormField name="companyName" label="Razón social" max={L.companyName} placeholder="Taller Mecánico S.L." />
              <TextFormField name="companyCif" label="CIF / NIF" max={L.companyCif} placeholder="B12345678" />

              <SectionTitle>Dirección</SectionTitle>

              <TextFormField
                name="companyAddress"
                label="Dirección"
                max={L.companyAddress}
                placeholder="Calle, número..."
                className="md:col-span-2"
              />
              <TextFormField name="companyCity" label="Ciudad" max={L.companyCity} placeholder="Madrid" />
              <TextFormField
                name="companyPostalCode"
                label="Código postal"
                max={L.companyPostalCode}
                inputMode="numeric"
                placeholder="28001"
              />
              <TextFormField
                name="companyProvince"
                label="Provincia"
                max={L.companyProvince}
                placeholder="Madrid"
                className="md:col-span-2"
              />

              <SectionTitle>Contacto</SectionTitle>

              <TextFormField
                name="companyPhone"
                label="Teléfono"
                type="tel"
                inputMode="tel"
                max={L.companyPhone}
                placeholder="91 000 00 00"
              />
              <TextFormField
                name="companyEmail"
                label="Email"
                type="email"
                inputMode="email"
                max={L.companyEmail}
                placeholder="info@taller.com"
              />

              <SectionTitle>Facturación</SectionTitle>

              <NumberFormField
                name="defaultIvaPercent"
                label="IVA por defecto (%)"
                description="Tipo impositivo general. Se puede cambiar por línea en la factura."
                min={0}
                max={100}
                step="0.01"
                placeholder="21"
              />
              <NumberFormField
                name="defaultLaborRate"
                label="Tarifa de mano de obra por defecto (€/h)"
                description="Opcional. Se propone al apuntar mano de obra, a mano o con el asistente. Déjalo vacío si no quieres tarifa por defecto."
                min={0}
                max={9999.99}
                step="0.01"
                placeholder="45"
              />
              <TextFormField
                name="invoiceFooterText"
                label="Pie de factura"
                description="Texto legal que aparecerá al pie de las facturas y órdenes."
                multiline
                rows={3}
                max={L.invoiceFooterText}
                placeholder="Registro mercantil de Madrid, tomo XX, folio XX..."
                inputClassName="resize-none"
                className="md:col-span-2"
              />

              <div className="flex flex-col gap-2 md:col-span-2">
                {serverMessage ? (
                  <p role="alert" className="text-sm text-destructive">
                    {serverMessage}
                  </p>
                ) : null}
                <div className="flex items-center gap-3">
                  <Button type="submit" disabled={settingsMutation.isPending}>
                    {settingsMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
                  </Button>
                  {settingsMutation.isSuccess && !form.formState.isDirty ? (
                    <span className="text-sm text-success">Cambios guardados</span>
                  ) : null}
                </div>
              </div>
            </form>
          </Form>
        ) : null}
      </div>
    </div>
  )
}
