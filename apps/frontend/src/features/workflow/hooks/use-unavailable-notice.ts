import { useEffect } from 'react'

/**
 * Avisa de que «Hoy» no tiene nada para el usuario, salvo con un diálogo abierto: el padre cambiaría
 * de vista y desmontaría el diálogo con lo escrito (T-0079). Se avisa al cerrarlo.
 */
export function useUnavailableNotice(unavailable: boolean, dialogOpen: boolean, onUnavailable?: () => void) {
  useEffect(() => {
    if (unavailable && !dialogOpen) onUnavailable?.()
  }, [unavailable, dialogOpen, onUnavailable])
}
