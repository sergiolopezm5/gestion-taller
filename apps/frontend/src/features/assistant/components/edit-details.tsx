import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/**
 * Datos de una tarjeta como resumen de una línea por dato; los controles quedan plegados tras
 * «Editar datos» salvo que haya algo pendiente o con aviso (`forceOpen`).
 */
export function EditDetails({
  summary,
  forceOpen,
  children,
}: {
  /** Una línea por dato, ya en texto legible. */
  summary: ReadonlyArray<{ label: string; value: string }>
  /** Hay algo pendiente o con aviso: los controles salen abiertos. */
  forceOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const shown = open || Boolean(forceOpen)

  return (
    <div className="space-y-2">
      <dl className="space-y-0.5 text-sm">
        {summary.map((line) => (
          <div key={line.label} className="flex gap-2">
            <dt className="shrink-0 text-muted-foreground">{line.label}:</dt>
            <dd className="min-w-0 break-words">{line.value}</dd>
          </div>
        ))}
      </dl>
      {forceOpen ? null : (
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 p-0 text-sm lg:min-h-0"
          aria-expanded={shown}
          onClick={() => setOpen((current) => !current)}
        >
          {shown ? 'Ocultar datos' : 'Editar datos'}
        </Button>
      )}
      {shown ? <div className="space-y-3">{children}</div> : null}
    </div>
  )
}
