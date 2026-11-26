import { useContext } from 'react'
import { AppAlertContext } from '@/shared/ui/app-alert-context'

export function useAppAlert() {
  const context = useContext(AppAlertContext)
  if (!context) {
    throw new Error('useAppAlert must be used within AppAlertProvider')
  }
  return context
}
