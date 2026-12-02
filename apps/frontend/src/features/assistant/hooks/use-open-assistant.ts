import { useMatch } from 'react-router-dom'
import { useAssistantPanel } from '@/features/assistant/hooks/assistant-context'
import { useAssistantEnabled } from '@/features/assistant/hooks/use-assistant'

/**
 * Abrir el asistente desde un botón global (barra inferior, sidebar). En la ficha de OT
 * (`/work-orders/:id` exacta; las rutas hijas no cuentan) la OT queda fijada como contexto.
 */
export function useOpenAssistant() {
  const enabled = useAssistantEnabled()
  const { open } = useAssistantPanel()
  const match = useMatch('/work-orders/:id')
  const workOrderId = match?.params.id

  return {
    enabled,
    openAssistant: () => open(workOrderId ? { contextWorkOrderId: workOrderId } : undefined),
  }
}
