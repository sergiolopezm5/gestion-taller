import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { listenServiceWorkerNavigate } from './register-sw'

/** Al tocar un aviso con la app abierta, el SW pide ir a su pantalla: se navega con el router. */
export function useServiceWorkerNavigate() {
  const navigate = useNavigate()
  useEffect(() => listenServiceWorkerNavigate((url) => navigate(url)), [navigate])
}
