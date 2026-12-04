import type { ReactNode } from 'react'

export function LoadingState({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="space-y-3 rounded-surface border bg-card p-4" aria-live="polite" aria-busy="true">
      <div className="h-3 w-1/3 animate-pulse rounded-full bg-muted" />
      <div className="h-3 w-2/3 animate-pulse rounded-full bg-muted" />
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function ErrorState({
  message,
  action,
}: {
  message: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-surface border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
      <p>{message}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}

export function EmptyState({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-surface border border-dashed bg-card p-6 text-center">
      <p className="font-medium">{title}</p>
      {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  )
}
