import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type StatusBadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

const TONES: Record<StatusBadgeTone, string> = {
  neutral: 'border-border bg-muted text-muted-foreground',
  info: 'border-info/25 bg-info/10 text-info',
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-destructive/30 bg-destructive/10 text-destructive',
}

/** Insignia de estado con icono opcional y texto visible, sobre tokens semánticos. */
export function StatusBadge({
  tone = 'neutral',
  icon,
  children,
  className,
  title,
}: {
  tone?: StatusBadgeTone
  icon?: ReactNode
  children: ReactNode
  className?: string
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex max-w-full items-start gap-1 rounded-md border px-2 py-1 text-xs font-semibold leading-4',
        TONES[tone],
        className,
      )}
    >
      {icon ? <span className="mt-0.5 shrink-0 [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span> : null}
      <span className="min-w-0">{children}</span>
    </span>
  )
}
