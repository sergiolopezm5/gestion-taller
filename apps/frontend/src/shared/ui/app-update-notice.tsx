import { useEffect } from 'react'
import { applyUpdate, useServiceWorkerUpdate } from '@/shared/pwa/register-sw'
import { useToast } from '@/shared/ui/use-toast'

/** Avisa de una versión nueva de la app (ADR 0006): no recarga sola, para no cortar un formulario. */
export function AppUpdateNotice() {
  const updateAvailable = useServiceWorkerUpdate()
  const toast = useToast()

  useEffect(() => {
    if (!updateAvailable) return
    toast({
      title: 'Hay una versión nueva de la app',
      tone: 'info',
      persistent: true,
      action: { label: 'Actualizar', onClick: applyUpdate },
    })
  }, [toast, updateAvailable])

  return null
}
