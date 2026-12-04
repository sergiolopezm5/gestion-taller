import { createContext } from 'react'
import type { AlertModalOptions, ConfirmOptions, PromptOptions } from '@/shared/ui/app-alert-modal'

export type AppAlertApi = {
  alert: (options: AlertModalOptions) => Promise<void>
  confirm: (options: ConfirmOptions) => Promise<boolean>
  prompt: (options: PromptOptions) => Promise<string | null>
}

export const AppAlertContext = createContext<AppAlertApi | null>(null)
