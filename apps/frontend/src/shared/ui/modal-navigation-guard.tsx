import { useContext, useEffect, useRef } from 'react'
import {
  NavigationType,
  UNSAFE_DataRouterContext as DataRouterContext,
  useBlocker,
  type BlockerFunction,
} from 'react-router-dom'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/** Rutas a las que nunca se bloquea la salida (la sesión caducada manda al login). */
const NEVER_BLOCK = new Set(['/login'])

const shouldBlock: BlockerFunction = ({ currentLocation, nextLocation, historyAction }) => {
  if (NEVER_BLOCK.has(nextLocation.pathname)) return false
  // Atrás/adelante (el gesto del móvil) o salir de la pantalla. Un cambio de la búsqueda en la misma
  // ruta (p. ej. quitar `?create=` al cerrar con la X ya confirmada) no se bloquea.
  return historyAction === NavigationType.Pop || currentLocation.pathname !== nextLocation.pathname
}

/**
 * «¿Descartar cambios?» al navegar con un modal con cambios abierto (T-0079). Se monta solo mientras
 * hace falta: React Router atiende a un único blocker a la vez y el último registrado manda.
 * Fuera de un data router (pruebas, montajes sueltos) no hace nada: `useBlocker` fallaría.
 */
export function ModalNavigationGuard({ draft }: { draft?: { flush: () => void } }) {
  const dataRouter = useContext(DataRouterContext)
  return dataRouter ? <NavigationBlocker draft={draft} /> : null
}

function NavigationBlocker({ draft }: { draft?: { flush: () => void } }) {
  const { confirm } = useAppAlert()
  const blocker = useBlocker(shouldBlock)
  const asking = useRef(false)

  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return
    asking.current = true
    // Con borrador (D-441) salir lo conserva: se guarda y se sale. Sin él, se descarta.
    void confirm(
      draft
        ? {
            tone: 'info',
            title: '¿Salir?',
            description: 'Lo que has escrito queda guardado como borrador durante 24 h.',
            confirmAction: { label: 'Salir' },
            cancelAction: { label: 'Seguir aquí' },
          }
        : {
            tone: 'warning',
            title: '¿Descartar cambios?',
            description: 'Se perderán los cambios que no has guardado.',
            confirmAction: { label: 'Descartar' },
          },
    )
      .then((leave) => {
        if (!leave) return blocker.reset()
        draft?.flush()
        return blocker.proceed()
      })
      .finally(() => {
        asking.current = false
      })
  }, [blocker, confirm, draft])

  return null
}
