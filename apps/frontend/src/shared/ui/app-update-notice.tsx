import { useCallback, useEffect, useState } from 'react'
import { allHaveDrafts, flushAllDrafts, hasOpenDirtyForms } from '@/shared/forms/open-forms'
import { applyUpdate, useServiceWorkerUpdate } from '@/shared/pwa/register-sw'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { useToast } from '@/shared/ui/use-toast'

/** Avisa de una versión nueva de la app (ADR 0006): no recarga sola, para no cortar un formulario. */
export function AppUpdateNotice() {
  const updateAvailable = useServiceWorkerUpdate()
  const toast = useToast()
  const { confirm } = useAppAlert()
  // El botón del toast lo cierra al pulsarlo: con «Ahora no» se vuelve a ofrecer la versión nueva.
  const [offer, setOffer] = useState(0)

  // Con un formulario con cambios abierto, pregunta y guarda su borrador antes de recargar (T-0080).
  const guardedApplyUpdate = useCallback(async () => {
    if (hasOpenDirtyForms()) {
      const ok = await confirm({
        tone: 'warning',
        title: '¿Actualizar ahora?',
        description: allHaveDrafts()
          ? 'Tienes un formulario sin guardar. Se guardará como borrador y la app se recargará.'
          : 'Tienes un formulario sin guardar. Se guardará como borrador y la app se recargará. Los cambios de los formularios sin borrador se perderán.',
        confirmAction: { label: 'Actualizar' },
        cancelAction: { label: 'Ahora no' },
      })
      if (!ok) {
        setOffer((n) => n + 1)
        return
      }
      flushAllDrafts()
    }
    applyUpdate()
  }, [confirm])

  useEffect(() => {
    if (!updateAvailable) return
    toast({
      title: 'Hay una versión nueva de la app',
      tone: 'info',
      persistent: true,
      action: { label: 'Actualizar', onClick: () => void guardedApplyUpdate() },
    })
  }, [toast, updateAvailable, guardedApplyUpdate, offer])

  return null
}
