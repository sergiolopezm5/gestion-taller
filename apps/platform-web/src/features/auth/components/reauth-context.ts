import { createContext } from 'react'

export type ReauthApi = {
  /** Ejecuta la acción; si la API pide re-autenticación, pide el TOTP y la reintenta una vez. */
  withReauth: <T>(action: () => Promise<T>) => Promise<T>
}

export const ReauthContext = createContext<ReauthApi | null>(null)

/** Se lanza cuando la persona cierra el modal sin re-autenticarse. */
export class ReauthCancelledError extends Error {
  constructor() {
    super('Re-autenticación cancelada')
    this.name = 'ReauthCancelledError'
  }
}
