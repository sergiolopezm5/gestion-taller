import { createContext } from 'react'

export type ToastTone = 'success' | 'info'

export interface ToastOptions {
  title: string
  tone?: ToastTone
  /** Acción opcional: un enlace dentro de la app (p. ej. «Ver» la cita creada) o una función («Actualizar»). */
  action?: { label: string } & ({ to: string; onClick?: never } | { onClick: () => void; to?: never })
  /** No se cierra solo: queda hasta que el usuario lo cierre o pulse la acción. */
  persistent?: boolean
}

export type ToastApi = (options: ToastOptions) => void

export const ToastContext = createContext<ToastApi | null>(null)
