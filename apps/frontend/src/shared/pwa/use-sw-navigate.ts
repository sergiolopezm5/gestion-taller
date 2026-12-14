import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { flushAllDrafts } from '@/shared/forms/open-forms'
import { listenServiceWorkerNavigate } from './register-sw'

/**
 * Al tocar un aviso con la app abierta, el SW pide ir a su pantalla: se navega con el router.
 * Antes se guardan los borradores de los formularios abiertos (T-0080, D-441).
 */
export function useServiceWorkerNavigate() {
  const navigate = useNavigate()
  useEffect(
    () =>
      listenServiceWorkerNavigate((url) => {
        flushAllDrafts()
        navigate(url)
      }),
    [navigate],
  )
}
