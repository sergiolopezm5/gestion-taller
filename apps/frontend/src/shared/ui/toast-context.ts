import { createContext } from 'react'

export type ToastTone = 'success' | 'info'

export interface ToastOptions {
  title: string
  tone?: ToastTone
  /** Enlace opcional dentro de la app (p. ej. «Ver» la cita creada). */
  action?: { label: string; to: string }
}

export type ToastApi = (options: ToastOptions) => void

export const ToastContext = createContext<ToastApi | null>(null)
