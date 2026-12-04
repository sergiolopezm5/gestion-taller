import { useContext } from 'react'
import { ToastContext } from '@/shared/ui/toast-context'

/** Aviso no invasivo que se va solo: `toast({ title, tone: 'success' | 'info', action? })`. */
export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return context
}
