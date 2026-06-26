import type { ReactNode } from 'react'

export function InventoryTabShell({
  title,
  description,
  actions,
  mobileCompact = false,
  children,
}: {
  title: string
  description?: string
  actions?: ReactNode
  mobileCompact?: boolean
  children: ReactNode
}) {
  return (
    <section
      className={
        mobileCompact
          ? '-mx-4 -mt-4 space-y-3 border-y bg-card px-3 py-3 md:mx-0 md:mt-0 md:space-y-4 md:rounded-2xl md:border md:p-5'
          : 'space-y-4 rounded-2xl border bg-card p-5'
      }
    >
      <div
        className={
          mobileCompact
            ? 'hidden flex-col gap-3 md:flex md:flex-row md:items-end md:justify-between'
            : 'flex flex-col gap-3 md:flex-row md:items-end md:justify-between'
        }
      >
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  )
}
