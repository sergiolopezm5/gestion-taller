import { useState } from 'react'
import { promptInstall, useInstallMode } from '@/shared/pwa/install-store'
import { IosInstallDialog } from '@/shared/ui/ios-install-dialog'

/** Acción de «Instalar app»: aviso nativo (Chrome y Edge) o pasos de iOS. Un solo sitio para topbar y página. */
export function useInstallApp() {
  const { mode, isSecureContext, supportsInstallPrompt } = useInstallMode()
  const [stepsOpen, setStepsOpen] = useState(false)

  async function install() {
    if (mode === 'prompt') await promptInstall()
    else if (mode === 'ios-steps') setStepsOpen(true)
  }

  const dialog = <IosInstallDialog open={stepsOpen} onOpenChange={setStepsOpen} />
  return { mode, isSecureContext, supportsInstallPrompt, install, dialog }
}
