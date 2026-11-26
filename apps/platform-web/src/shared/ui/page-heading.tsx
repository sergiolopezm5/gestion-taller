import type { ReactNode } from 'react'

/** Título de página. Las acciones se muestran aquí solo en móvil (en escritorio van en la barra). */
export function PageHeading({ title, mobileActions }: { title: string; mobileActions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {mobileActions ? <div className="flex flex-wrap gap-2 md:hidden">{mobileActions}</div> : null}
    </div>
  )
}
