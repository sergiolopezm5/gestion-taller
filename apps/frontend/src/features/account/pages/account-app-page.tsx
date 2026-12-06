import { CheckCircle2, Download, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { installUnavailableReason } from '@/shared/pwa/install'
import { useInstallApp } from '@/shared/ui/install-app'
import { PageContainer } from '@/shared/ui/page-container'

/** «App y avisos»: instalar la app (todos los roles). Los avisos llegan con T-0038. */
export function AccountAppPage() {
  const { mode, isSecureContext, supportsInstallPrompt, install, dialog } = useInstallApp()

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
      {dialog}
    </PageContainer>
  )
}
