import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router-dom'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/**
 * Aviso «¿Descartar cambios?» al salir de una página de ajustes con cambios sin guardar (D-381):
 * al navegar a otra ruta y al cerrar o recargar la pestaña. Con `isDirty` en falso no hace nada.
 */
export function useUnsavedChangesGuard(isDirty: boolean) {
  const { confirm } = useAppAlert()
  const blocker = useBlocker(isDirty)
  const asking = useRef(false)

  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return
    asking.current = true
    void confirm({
      tone: 'warning',
      title: '¿Descartar cambios?',
      description: 'Se perderán los cambios que no has guardado.',
      confirmAction: { label: 'Descartar' },
    })
      .then((discard) => (discard ? blocker.proceed() : blocker.reset()))
      .finally(() => {
        asking.current = false
      })
  }, [blocker, confirm])

  useEffect(() => {
    if (!isDirty) return
    const handler = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [isDirty])
}
