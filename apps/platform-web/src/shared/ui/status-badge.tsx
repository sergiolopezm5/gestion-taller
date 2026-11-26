import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

export type StatusMeta = { label: string; tone: StatusTone }

const TONE_CLASS: Record<StatusTone, string> = {
  success: 'border-transparent bg-success/15 text-success',
  warning: 'border-transparent bg-warning/15 text-warning',
  danger: 'border-transparent bg-destructive/10 text-destructive',
  info: 'border-transparent bg-info/15 text-info',
  neutral: 'border-transparent bg-muted text-muted-foreground',
}

/** Badge de estado con color semántico. El texto siempre acompaña al color. */
export function StatusBadge({ meta, className }: { meta: StatusMeta; className?: string }) {
  return <Badge className={cn(TONE_CLASS[meta.tone], className)}>{meta.label}</Badge>
}
