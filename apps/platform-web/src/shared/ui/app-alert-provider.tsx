import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AppAlertModal,
  type AlertModalOptions,
  type AlertRequest,
  type ConfirmOptions,
  type PromptOptions,
} from '@/shared/ui/app-alert-modal'
import { AppAlertContext } from '@/shared/ui/app-alert-context'

type QueueItem =
  | {
      id: number
      request: { kind: 'alert'; options: AlertModalOptions }
      resolve: () => void
    }
  | {
      id: number
      request: { kind: 'confirm'; options: ConfirmOptions }
      resolve: (value: boolean) => void
    }
  | {
      id: number
      request: { kind: 'prompt'; options: PromptOptions }
      resolve: (value: string | null) => void
    }

export function AppAlertProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<QueueItem[]>([])
  const nextIdRef = useRef(1)

  const active = queue[0] ?? null

  const shiftQueue = useCallback(() => {
    setQueue((current) => current.slice(1))
  }, [])

  const alert = useCallback((options: AlertModalOptions) => {
    return new Promise<void>((resolve) => {
      const id = nextIdRef.current++
      setQueue((current) => [...current, { id, request: { kind: 'alert', options }, resolve }])
    })
  }, [])

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      const id = nextIdRef.current++
      setQueue((current) => [...current, { id, request: { kind: 'confirm', options }, resolve }])
    })
  }, [])

  const prompt = useCallback((options: PromptOptions) => {
    return new Promise<string | null>((resolve) => {
      const id = nextIdRef.current++
      setQueue((current) => [...current, { id, request: { kind: 'prompt', options }, resolve }])
    })
  }, [])

  const handleCancel = useCallback(() => {
    if (!active) return
    if (active.request.kind === 'alert') {
      ;(active.resolve as () => void)()
    }
    if (active.request.kind === 'confirm') {
      ;(active.resolve as (value: boolean) => void)(false)
    }
    if (active.request.kind === 'prompt') {
      ;(active.resolve as (value: string | null) => void)(null)
    }
    shiftQueue()
  }, [active, shiftQueue])

  const handleConfirm = useCallback((value?: string) => {
    if (!active) return
    if (active.request.kind === 'alert') {
      ;(active.resolve as () => void)()
    }
    if (active.request.kind === 'confirm') {
      ;(active.resolve as (value: boolean) => void)(true)
    }
    if (active.request.kind === 'prompt') {
      ;(active.resolve as (value: string | null) => void)(value ?? null)
    }
    shiftQueue()
  }, [active, shiftQueue])

  const contextValue = useMemo(
    () => ({
      alert,
      confirm,
      prompt,
    }),
    [alert, confirm, prompt],
  )

  return (
    <AppAlertContext.Provider value={contextValue}>
      {children}
      <AppAlertModal
        key={active?.id ?? 0}
        request={(active?.request ?? null) as AlertRequest | null}
        onCancel={handleCancel}
        onConfirm={handleConfirm}
      />
    </AppAlertContext.Provider>
  )
}
