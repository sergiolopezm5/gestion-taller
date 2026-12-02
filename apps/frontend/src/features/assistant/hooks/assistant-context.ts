import { createContext, useContext } from 'react'

export interface OpenAssistantOptions {
  /** OT desde la que se abre (ficha de OT): las acciones se resuelven contra ella. */
  contextWorkOrderId?: string
  /** Retoma un borrador abierto (desde la bandeja) en lugar de empezar uno nuevo. */
  draftId?: string
}

export interface AssistantPanelContextValue {
  isOpen: boolean
  open: (options?: OpenAssistantOptions) => void
  close: () => void
}

export const AssistantPanelContext = createContext<AssistantPanelContextValue | null>(null)

export function useAssistantPanel(): AssistantPanelContextValue {
  const value = useContext(AssistantPanelContext)
  if (!value) throw new Error('useAssistantPanel debe usarse dentro de AssistantProvider')
  return value
}
