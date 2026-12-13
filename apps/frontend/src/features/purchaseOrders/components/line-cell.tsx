import type { ReactNode } from 'react'

/** Celda de una tabla de líneas con su mensaje de error compacto debajo del control. */
export function LineCell({ errorId, message, children }: { errorId: string; message?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-0.5">
      {children}
      {message ? (
        <p id={errorId} className="px-1 text-xs text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  )
}
