import type { ReactNode } from 'react'

export type DetailItem = { label: string; value: ReactNode }

/** Pares etiqueta/valor de una ficha. Los valores se pintan como texto. */
export function DetailList({ items }: { items: DetailItem[] }) {
  return (
    <dl className="grid gap-3 rounded-surface border bg-card p-4 shadow-card sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="break-words text-sm">{item.value || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}
