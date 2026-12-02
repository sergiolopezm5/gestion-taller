import { useMemo, useState, type ReactNode } from 'react'
import { AssistantPanel } from '@/features/assistant/components/assistant-panel'
import {
  AssistantPanelContext,
  type AssistantPanelContextValue,
  type OpenAssistantOptions,
} from '@/features/assistant/hooks/assistant-context'

interface PanelState {
  open: boolean
  session: number
  contextWorkOrderId: string | null
  draftId: string | null
}

/** Guarda si el panel está abierto y con qué OT. El panel se monta con una `key` nueva por apertura. */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PanelState>({ open: false, session: 0, contextWorkOrderId: null, draftId: null })

  const value = useMemo<AssistantPanelContextValue>(
    () => ({
      isOpen: state.open,
      open: (options?: OpenAssistantOptions) =>
        setState((prev) => ({
          open: true,
          session: prev.session + 1,
          contextWorkOrderId: options?.contextWorkOrderId ?? null,
          draftId: options?.draftId ?? null,
        })),
      close: () => setState((prev) => ({ ...prev, open: false })),
    }),
    [state.open],
  )

  return (
    <AssistantPanelContext.Provider value={value}>
      {children}
      {state.session > 0 ? (
        <AssistantPanel
          key={state.session}
          open={state.open}
          contextWorkOrderId={state.contextWorkOrderId}
          draftId={state.draftId}
          onClose={value.close}
        />
      ) : null}
    </AssistantPanelContext.Provider>
  )
}
