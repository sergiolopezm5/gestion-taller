import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Download, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { queryKeys } from '@/shared/api/query-keys'
import { installUnavailableReason } from '@/shared/pwa/install'
import { getPushConfig, type PushConfig } from '@/shared/pwa/push-api'
import { useInstallApp } from '@/shared/ui/install-app'
import { PageContainer } from '@/shared/ui/page-container'
import { PushDevices } from '../components/push-devices'
import { PushSettings } from '../components/push-settings'
import { usePushDevice } from '../hooks/use-push-device'

/** «App y avisos» (todos los roles): instalar la app y, si el servidor tiene push, los avisos (D-243). */
export function AccountAppPage() {
  const { mode, isSecureContext, supportsInstallPrompt, install, dialog } = useInstallApp()
  const configQuery = useQuery({ queryKey: queryKeys.pushConfig, queryFn: getPushConfig, staleTime: 5 * 60_000 })
  const config = configQuery.data

  return (
    <PageContainer className="mx-auto max-w-2xl space-y-4">
      <section className="space-y-3 rounded-surface border bg-card p-4 shadow-card">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Instalar app</h2>
          <p className="text-sm text-muted-foreground">
            Añade la app al móvil o al ordenador para abrirla desde su icono, en una ventana propia.
          </p>
        </div>

        {mode === 'installed' ? (
          <p className="flex items-center gap-2 text-sm text-success">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            La app ya está instalada en este dispositivo.
          </p>
        ) : null}

        {mode === 'unavailable' ? (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {installUnavailableReason({ isSecureContext, supportsInstallPrompt })}
          </p>
        ) : null}

        {mode === 'prompt' || mode === 'ios-steps' ? (
          <Button onClick={() => void install()}>
            <Download aria-hidden="true" />
            Instalar app
          </Button>
        ) : null}
      </section>

      {/* Sin push en el servidor (o sin respuesta), la sección de avisos ni aparece. */}
      {config?.enabled ? (
        <PushSections config={config} onShowInstallSteps={mode === 'ios-steps' ? () => void install() : undefined} />
      ) : null}
      {dialog}
    </PageContainer>
  )
}

function PushSections({ config, onShowInstallSteps }: { config: PushConfig; onShowInstallSteps?: () => void }) {
  const pushDevice = usePushDevice()
  return (
    <>
      <PushSettings config={config} pushDevice={pushDevice} onShowInstallSteps={onShowInstallSteps} />
      <PushDevices pushDevice={pushDevice} />
    </>
  )
}
