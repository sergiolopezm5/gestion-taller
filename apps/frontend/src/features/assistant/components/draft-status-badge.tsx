import { Badge } from '@/components/ui/badge'
import { draftStatusLabel, draftStatusTone, type StatusTone } from '@/features/assistant/lib/draft-summary'
import type { DraftStatus } from '@/features/assistant/model/types'
import { cn } from '@/lib/utils'

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'border-success/40 bg-success/10 text-success',
  warning: 'border-warning/40 bg-warning/10 text-foreground',
  destructive: 'border-destructive/40 bg-destructive/10 text-destructive',
  muted: 'bg-muted text-muted-foreground',
}

export function DraftStatusBadge({ status }: { status: DraftStatus }) {
  return (
    <Badge variant="outline" className={cn('shrink-0 whitespace-nowrap', TONE_CLASSES[draftStatusTone(status)])}>
      {draftStatusLabel(status)}
    </Badge>
  )
}
